"""Search for jobs, confirm they are open and save the new ones in data/private/found/.

Run from agents/:  uv run python -m job_agents.search
"""

import argparse
import json
import re
from collections.abc import Sequence
from datetime import datetime
from pathlib import Path
from typing import Any

import anthropic

from job_agents.evaluator.claude import PRICES, Budget, BudgetExceededError
from job_agents.list_jobs import list_board
from job_agents.save_jobs import PRIVATE_DIR, Job, JobNotFoundError, read_urls, to_markdown
from job_agents.search.decisions import describe_decisions, read_decisions
from job_agents.search.job_sites import JOB_SITES, make_keywords
from job_agents.search.pages import (
    FetchBytes,
    PageReader,
    UnreadablePageError,
    board_of,
    source_name,
    url_key,
)
from job_agents.search.pages import fetch_bytes as default_fetch
from job_agents.search.target import read_target
from job_agents.search.triage import Candidate, triage
from job_agents.search.web import ANGLES, search_round


def fingerprint(job: Job) -> str:
    """The same job on two sites has different links but the same title and beginning."""
    return " ".join(re.findall(r"\w+", f"{job.title} {job.text}".lower())[:60])


def read_found(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def run(
    client: anthropic.Anthropic,
    model: str,
    limit: float,
    rounds: int,
    max_jobs: int,
    private_dir: Path = PRIVATE_DIR,
    fetch: FetchBytes = default_fetch,
) -> dict[str, Any]:
    started = datetime.now()
    cv = (private_dir / "cv.md").read_text(encoding="utf-8")
    target = read_target(private_dir / "target.json")
    found_dir = private_dir / "found"
    found_dir.mkdir(exist_ok=True)
    found = read_found(found_dir / "found.json")
    opinions = describe_decisions(found, read_decisions(found_dir))
    target = target.model_copy(update={"earlier_decisions": opinions})
    known_keys = {entry["key"] for entry in found}
    known_jobs = {entry["fingerprint"] for entry in found}
    budget = Budget(limit)
    reader = PageReader(started.date(), fetch)
    log: dict[str, Any] = {
        "started": started.isoformat(timespec="seconds"),
        "model": model,
        "limit": limit,
        "spent": 0.0,
        "queries": [],
        "keywords": [],
        "lists": [],
        "errors": [],
        "skipped": [],
        "closed": [],
        "saved": [],
    }

    def report_error(where: str, error: Exception | str) -> None:
        text = error if isinstance(error, str) else f"{type(error).__name__}: {error}"
        log["errors"].append({"where": where, "error": text})
        print(f"  ERROR {where}: {text}")

    # 1. Search the web.
    candidates: dict[str, Candidate] = {}
    boards = {board.lower(): board for board in read_urls(private_dir / "boards.txt")}
    known_boards = len(boards)
    for number, angle in enumerate(ANGLES[:rounds], start=1):
        try:
            result = search_round(client, model, cv, target, angle, log["queries"], budget)
        except BudgetExceededError as error:
            report_error(f"search {number}", error)
            break
        except (anthropic.APIConnectionError, anthropic.APIStatusError) as error:
            report_error(f"search {number}", error)
            continue
        log["queries"] += result.queries
        if result.error:
            report_error(f"search {number}", result.error)
        for url in result.invented:
            report_error(f"search {number}", f"link that was not in the results: {url}")
        for link in result.links:
            if board := board_of(link.url):
                boards.setdefault(board.lower(), board)
            if link.kind == "job":
                candidates.setdefault(url_key(link.url), Candidate(link.title, "", link.url))
            elif not board_of(link.url):
                log["lists"].append(link.url)
        print(f"Search {number}: {len(result.links)} links, ${result.cost:.3f}")

    # 2. Look at every opening of the companies known so far.
    (private_dir / "boards.txt").write_text("".join(f"{url}\n" for url in boards.values()))
    print(f"\nCompanies: {len(boards)} ({len(boards) - known_boards} new)")
    for board in boards.values():
        try:
            openings = list_board(board, lambda url: json.loads(fetch(url)))
        except (OSError, ValueError, KeyError) as error:
            report_error(board, error)
            continue
        for title, location, url in openings:
            # Replaces what the web search found: this one has the location.
            candidates[url_key(url)] = Candidate(title, location, url)

    # 3. Ask the job sites with an API. They return the complete job, so it is kept.
    complete: dict[str, Job] = {}
    try:
        log["keywords"] = make_keywords(client, cv, target, budget)
    except (
        BudgetExceededError,
        ValueError,
        anthropic.APIConnectionError,
        anthropic.APIStatusError,
    ) as error:
        report_error("keywords", error)
    for site, search_site in JOB_SITES.items():
        before = len(complete)
        for keyword in log["keywords"]:
            try:
                jobs = search_site(keyword, target, fetch)
            except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
                report_error(f"{site}: {keyword}", error)
                break  # The site is failing: do not insist.
            for job in jobs:
                complete.setdefault(url_key(job.url), job)
        print(f"{site}: {len(complete) - before} jobs")
    for key, job in complete.items():
        candidates[key] = Candidate(job.title, job.location, job.url)

    # 4. Discard by title and location.
    new = [candidate for key, candidate in candidates.items() if key not in known_keys]
    try:
        chosen = triage(client, cv, target, new, budget)
    except (BudgetExceededError, anthropic.APIConnectionError, anthropic.APIStatusError) as error:
        report_error("filter", error)
        chosen = []
    print(f"Jobs: {len(candidates)} found, {len(new)} new, {len(chosen)} worth reading\n")

    # 5. Read each one, confirm it is open and save it.
    for candidate in chosen:
        if len(log["saved"]) >= max_jobs:
            log["skipped"].append({"url": candidate.url, "reason": "over the maximum per run"})
            continue
        try:
            job = complete.get(url_key(candidate.url)) or reader.read(candidate.url)
        except JobNotFoundError:
            log["closed"].append(candidate.url)
            continue
        except UnreadablePageError as error:
            log["skipped"].append({"url": candidate.url, "reason": str(error)})
            continue
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
            report_error(candidate.url, error)
            continue
        mark = fingerprint(job)
        if mark in known_jobs:
            log["skipped"].append({"url": candidate.url, "reason": "duplicate"})
            continue
        known_jobs.add(mark)
        job_id = f"{len(found) + 1:03}"
        slug = re.sub(r"[^a-z0-9]+", "-", f"{job.company} {job.title}".lower()).strip("-")[:60]
        name = f"{job_id}-{slug}.md"
        (found_dir / name).write_text(to_markdown(job), encoding="utf-8")
        found.append(
            {
                "id": job_id,
                "file": name,
                "title": job.title,
                "company": job.company,
                "location": job.location,
                "salary": job.salary,
                "url": job.url,
                "source": source_name(job.url),
                "key": url_key(candidate.url),
                "fingerprint": mark,
                "confirmed_open": started.isoformat(timespec="seconds"),
            }
        )
        (found_dir / "found.json").write_text(
            json.dumps(found, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        log["saved"].append(job_id)
        print(f"  {job_id}  {job.title} | {job.company} | {job.location or '?'}")

    log["spent"] = round(budget.spent, 6)
    runs_dir = found_dir / "searches"
    runs_dir.mkdir(exist_ok=True)
    (runs_dir / f"{started:%Y%m%d-%H%M%S}.json").write_text(
        json.dumps(log, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(
        f"\n{len(log['saved'])} saved, {len(log['closed'])} closed, "
        f"{len(log['skipped'])} skipped, {len(log['errors'])} errors"
    )
    print(f"Cost: ${budget.spent:.4f} of ${limit:.2f}")
    return log


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="search", description="Search for new jobs.")
    parser.add_argument("--model", choices=PRICES, default="claude-sonnet-5-6")
    parser.add_argument("--limit", type=float, default=2.0, help="spending limit in dollars")
    parser.add_argument("--rounds", type=int, default=len(ANGLES), choices=range(1, 5))
    parser.add_argument("--max-jobs", type=int, default=30, help="new jobs to save per run")
    args = parser.parse_args(argv)
    client = anthropic.Anthropic(max_retries=0, timeout=300)
    run(client, args.model, args.limit, args.rounds, args.max_jobs)


if __name__ == "__main__":
    main()
