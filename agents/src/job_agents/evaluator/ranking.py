"""Put the jobs found by the search in one list, best first."""

import json
from pathlib import Path

from job_agents.evaluator.rating import Rating, rate
from job_agents.evaluator.schema import Evaluation
from job_agents.search.decisions import read_decisions

ORDER = {"high": 0, "medium": 1, "low": 2}


def read_evaluations(found_dir: Path) -> dict[str, dict]:
    """Return the latest valid evaluation of every job."""
    latest = {}
    for log_file in sorted((found_dir / "runs").glob("*.json")):
        for entry in json.loads(log_file.read_text(encoding="utf-8"))["jobs"]:
            if entry["status"] == "ok":
                latest[entry["job_id"]] = entry
    return latest


def already_evaluated(found_dir: Path) -> set[str]:
    return set(read_evaluations(found_dir))


def write_ranking(found_dir: Path) -> Path:
    evaluations = {
        job_id: Evaluation.model_validate(entry["evaluation"])
        for job_id, entry in read_evaluations(found_dir).items()
    }
    # Rated again from the saved answers, so a change in the rules applies without paying.
    jobs: list[tuple[dict, Evaluation, Rating]] = [
        (job, evaluations[job["id"]], rate(evaluations[job["id"]]))
        for job in json.loads((found_dir / "found.json").read_text(encoding="utf-8"))
        if job["id"] in evaluations
    ]
    decisions = read_decisions(found_dir)
    # The jobs without a decision go first. After that, the best ones.
    jobs.sort(key=lambda item: (item[0]["id"] in decisions, ORDER[item[2].fit], -item[2].score))

    lines = ["# To decide", ""]
    decided = False
    for job, evaluation, rating in jobs:
        decision = decisions.get(job["id"])
        if decision and not decided:
            lines += ["# Already decided", ""]
            decided = True
        required = [
            item
            for item in evaluation.requirements
            if item.importance == "required" and item.kind != "other"
        ]
        has = [item.name for item in required if item.match == "full"]
        missing = [item.name for item in required if item.match == "none"]
        lines += [
            f"## {job['id']} · {rating.fit.upper()} {rating.score:.0%} · {job['title']}",
            "",
            f"{job['company'] or '?'} · {job['location'] or '?'} · {job['salary'] or 'no salary'}",
            "",
            f"- Has: {', '.join(has) or '-'}",
            f"- Missing: {', '.join(missing) or '-'}",
        ]
        if decision:
            lines.append(f"- You said: **{decision.decision}**. {decision.reason}")
        if rating.fit != "high":
            lines.append(f"- Why not high: {'; '.join(rating.reasons)}")
        if job.get("source"):
            lines.append(f"- Source: {job['source']}")
        lines += [f"- {job['url']}", f"- Confirmed open: {job['confirmed_open'][:10]}", ""]
    path = found_dir / "ranking.md"
    path.write_text("\n".join(lines), encoding="utf-8")
    return path
