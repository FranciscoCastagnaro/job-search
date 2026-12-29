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

from job_agents.evaluator.claude import PRICES, Budget
from job_agents.progress import Progress
from job_agents.save_jobs import PRIVATE_DIR, Job, read_urls, to_markdown
from job_agents.search.decisions import describe_decisions, read_decisions
from job_agents.search.pages import FetchBytes, source_name
from job_agents.search.pages import fetch_bytes as default_fetch
from job_agents.search.pipeline import Known, search_jobs
from job_agents.search.target import read_target
from job_agents.search.web import ANGLES


def read_found(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


class FileMemory:
    """Keeps each job in its own file, and the list of all of them in found.json."""

    def __init__(self, private_dir: Path, found: list[dict]) -> None:
        self.private_dir = private_dir
        self.found_dir = private_dir / "found"
        self.found = found

    def save_boards(self, boards: list[str]) -> None:
        (self.private_dir / "boards.txt").write_text("".join(f"{url}\n" for url in boards))

    def save_job(self, job: Job, key: str, fingerprint: str) -> str:
        job_id = f"{len(self.found) + 1:03}"
        slug = re.sub(r"[^a-z0-9]+", "-", f"{job.company} {job.title}".lower()).strip("-")[:60]
        name = f"{job_id}-{slug}.md"
        (self.found_dir / name).write_text(to_markdown(job), encoding="utf-8")
        self.found.append(
            {
                "id": job_id,
                "file": name,
                "title": job.title,
                "company": job.company,
                "location": job.location,
                "salary": job.salary,
                "url": job.url,
                "source": source_name(job.url),
                "key": key,
                "fingerprint": fingerprint,
                "confirmed_open": datetime.now().isoformat(timespec="seconds"),
            }
        )
        (self.found_dir / "found.json").write_text(
            json.dumps(self.found, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        print(f"  {job_id}  {job.title} | {job.company} | {job.location or '?'}")
        return job_id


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
    found_dir = private_dir / "found"
    found_dir.mkdir(exist_ok=True)
    found = read_found(found_dir / "found.json")
    opinions = describe_decisions(found, read_decisions(found_dir))
    log = search_jobs(
        client,
        model,
        cv=(private_dir / "cv.md").read_text(encoding="utf-8"),
        target=read_target(private_dir / "target.json").model_copy(
            update={"earlier_decisions": opinions}
        ),
        known=Known(
            boards=read_urls(private_dir / "boards.txt"),
            keys={entry["key"] for entry in found},
            jobs={entry["fingerprint"] for entry in found},
        ),
        memory=FileMemory(private_dir, found),
        budget=Budget(limit),
        fetch=fetch,
        progress=Progress(),
        rounds=rounds,
        max_jobs=max_jobs,
    )
    runs_dir = found_dir / "searches"
    runs_dir.mkdir(exist_ok=True)
    (runs_dir / f"{started:%Y%m%d-%H%M%S}.json").write_text(
        json.dumps(log, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(
        f"\n{len(log['saved'])} saved, {len(log['closed'])} closed, "
        f"{len(log['skipped'])} skipped, {len(log['errors'])} errors"
    )
    print(f"Cost: ${log['spent']:.4f} of ${limit:.2f}")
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
