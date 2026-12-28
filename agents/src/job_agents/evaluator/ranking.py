"""Put the jobs found by the search in one list, best first."""

import json
from pathlib import Path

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
    evaluations = read_evaluations(found_dir)
    jobs = [
        (job, evaluations[job["id"]])
        for job in json.loads((found_dir / "found.json").read_text(encoding="utf-8"))
        if job["id"] in evaluations
    ]
    jobs.sort(key=lambda pair: (ORDER[pair[1]["fit"]], -pair[1]["score"]))

    lines = ["# Jobs found", ""]
    for job, entry in jobs:
        required = [
            item
            for item in entry["evaluation"]["requirements"]
            if item["importance"] == "required" and item["kind"] != "other"
        ]
        has = [item["name"] for item in required if item["match"] == "full"]
        missing = [item["name"] for item in required if item["match"] == "none"]
        blockers = [item["name"] for item in entry["evaluation"]["blockers"]]
        lines += [
            f"## {entry['fit'].upper()} {entry['score']:.0%} · {job['title']}",
            "",
            f"{job['company'] or '?'} · {job['location'] or '?'} · {job['salary'] or 'no salary'}",
            "",
            f"- Has: {', '.join(has) or '-'}",
            f"- Missing: {', '.join(missing) or '-'}",
        ]
        if blockers:
            lines.append(f"- Rules it out: {', '.join(blockers)}")
        lines += [f"- {job['url']}", f"- Confirmed open: {job['confirmed_open'][:10]}", ""]
    path = found_dir / "ranking.md"
    path.write_text("\n".join(lines), encoding="utf-8")
    return path
