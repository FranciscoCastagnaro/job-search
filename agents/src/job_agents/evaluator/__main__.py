"""Evaluate the saved jobs and compare the result with the ratings made by hand.

Run from agents/:  uv run python -m job_agents.evaluator --jobs 001 002

With --found, evaluate the new jobs from job_agents.search and write the list in
data/private/found/ranking.md, best first.
"""

import argparse
import json
from collections.abc import Sequence
from datetime import datetime
from pathlib import Path

import anthropic

from job_agents.evaluator.claude import PRICES, Budget, BudgetExceededError, evaluate
from job_agents.evaluator.ranking import already_evaluated, write_ranking
from job_agents.evaluator.rating import rate
from job_agents.evaluator.report import compare, describe, read_ratings
from job_agents.save_jobs import PRIVATE_DIR


def parse_args(argv: Sequence[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="evaluator", description="Evaluate the saved jobs.")
    parser.add_argument("--jobs", nargs="+", metavar="ID", help="for example 001 002 (default all)")
    parser.add_argument("--found", action="store_true", help="evaluate what the search found")
    parser.add_argument("--model", choices=PRICES, default="claude-sonnet-5-6")
    parser.add_argument("--limit", type=float, default=2.0, help="spending limit in dollars")
    return parser.parse_args(argv)


def find_jobs(jobs_dir: Path, wanted: list[str] | None) -> list[Path]:
    files = {path.name[:3]: path for path in sorted(jobs_dir.glob("[0-9][0-9][0-9]-*.md"))}
    unknown = set(wanted or []) - files.keys()
    if unknown:
        raise SystemExit(f"These jobs are not saved: {', '.join(sorted(unknown))}")
    return [path for job_id, path in files.items() if not wanted or job_id in wanted]


def run(
    client: anthropic.Anthropic,
    jobs: list[Path],
    model: str,
    limit: float,
    private_dir: Path = PRIVATE_DIR,
    found: bool = False,
) -> Path:
    cv = (private_dir / "cv.md").read_text(encoding="utf-8")
    if not cv.strip():
        raise SystemExit("cv.md is empty")
    # Only used to compare at the end: the ratings are never sent to Claude.
    # The jobs found by the search have their own numbers, so the ratings are not theirs.
    by_hand = {} if found else read_ratings(private_dir / "ratings.csv")

    started = datetime.now()
    runs_dir = private_dir / "found" / "runs" if found else private_dir / "runs"
    runs_dir.mkdir(exist_ok=True)
    log_file = runs_dir / f"{started:%Y%m%d-%H%M%S}-{model}.json"
    budget = Budget(limit)
    log = {
        "started": started.isoformat(timespec="seconds"),
        "model": model,
        "limit": limit,
        "spent": 0.0,
        "stopped": None,
        "jobs": [],
    }
    sections: list[str] = []
    fits: dict[str, str] = {}

    def save() -> None:
        log["spent"] = round(budget.spent, 6)
        log_file.write_text(json.dumps(log, indent=2, ensure_ascii=False), encoding="utf-8")
        log_file.with_suffix(".md").write_text("\n".join(sections), encoding="utf-8")

    print(f"{'job':<44}{'fit':<9}{'by hand':<10}{'score':>6}{'cost':>10}")
    for path in jobs:
        job_id = path.name[:3]
        posting = path.read_text(encoding="utf-8")
        try:
            outcome = evaluate(client, model, posting, cv, started.date(), budget)
        except BudgetExceededError as error:
            log["stopped"] = str(error)
            save()
            print(f"\nStopped before {job_id}: {error}")
            break

        entry = {
            "job_id": job_id,
            "file": path.name,
            "status": "ok" if outcome.evaluation else "error",
            "fit": None,
            "score": None,
            "cost": round(outcome.cost, 6),
            "input_tokens": outcome.input_tokens,
            "output_tokens": outcome.output_tokens,
            "attempts": outcome.attempts,
            "rejected": outcome.rejected,
            "evaluation": None,
        }
        if outcome.evaluation:
            rating = rate(outcome.evaluation)
            fits[job_id] = rating.fit
            entry |= {
                "fit": rating.fit,
                "score": round(rating.score, 3),
                "evaluation": outcome.evaluation.model_dump(),
            }
            sections.append(describe(path.stem, rating, outcome.evaluation, by_hand.get(job_id)))
            result, score = rating.fit, f"{rating.score:.0%}"
        else:
            result, score = "ERROR", "-"
        mine = by_hand.get(job_id, "-")
        print(f"{path.stem[:42]:<44}{result:<9}{mine:<10}{score:>6}{outcome.cost:>10.4f}")

        # Saved after every job, so a crash does not lose what was already paid for.
        log["jobs"].append(entry)
        save()

    print_summary(log, by_hand, fits)
    return log_file


def print_summary(log: dict, by_hand: dict[str, str], fits: dict[str, str]) -> None:
    done = log["jobs"]
    errors = [entry["job_id"] for entry in done if entry["status"] == "error"]
    retried = [entry["job_id"] for entry in done if entry["attempts"] > 1]
    print(f"\n{len(done) - len(errors)} evaluated, {len(errors)} errors, {len(retried)} retried")
    print(f"Cost: ${log['spent']:.4f} of ${log['limit']:.2f}")

    result = compare(by_hand, fits)
    if result.total:
        print(f"Same rating as yours: {result.matches} of {result.total}")
        print(f"Always answering your most common rating: {result.baseline} of {result.total}")
        for job, mine, its in result.mismatches:
            print(f"  {job}: you {mine}, evaluator {its}")
        if result.high_rated_low:
            print(f"  SERIOUS, high rated as low: {', '.join(result.high_rated_low)}")


def main(argv: Sequence[str] | None = None) -> None:
    args = parse_args(argv)
    found_dir = PRIVATE_DIR / "found"
    jobs = find_jobs(found_dir if args.found else PRIVATE_DIR / "jobs", args.jobs)
    if args.found and not args.jobs:
        done = already_evaluated(found_dir)
        jobs = [path for path in jobs if path.name[:3] not in done]
    if not jobs:
        raise SystemExit("There are no jobs to evaluate.")
    # evaluate() already retries. With the SDK's own retries, some calls would not be counted.
    client = anthropic.Anthropic(max_retries=0)
    log_file = run(client, jobs, args.model, args.limit, found=args.found)
    print(f"\nDetails: {log_file.with_suffix('.md')}")
    if args.found:
        print(f"Your list: {write_ranking(found_dir)}")


if __name__ == "__main__":
    main()
