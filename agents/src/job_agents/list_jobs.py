"""List the open technical jobs of several boards, to pick which ones to rate.

Reads one board URL per line from data/private/boards.txt and writes
data/private/open_jobs.txt. Mark a job by changing [ ] to [x]; save_jobs then
downloads the marked ones. Jobs that were already saved are not listed.

Run from agents/:  uv run python -m job_agents.list_jobs
"""

import re
from pathlib import Path
from urllib.parse import urlparse

from job_agents.save_jobs import (
    GREENHOUSE_HOSTS,
    LEVER_HOSTS,
    PRIVATE_DIR,
    FetchJson,
    ashby_locations,
    fetch_json,
    job_key,
    lever_location,
    read_picked_urls,
    read_urls,
)

TECHNICAL_TITLE = re.compile(
    r"\b(engineer|developer|software|data|ai|devops|sre|architect|programmer)\b", re.IGNORECASE
)


def list_board(board_url: str, fetch: FetchJson = fetch_json) -> list[tuple[str, str, str]]:
    """Return (title, location, url) for every technical job on a board."""
    parsed = urlparse(board_url)
    board = parsed.path.strip("/").split("/")[0]
    if not board:
        raise ValueError(f"the link has no board name: {board_url}")

    if parsed.hostname == "jobs.ashbyhq.com":
        data = fetch(f"https://api.ashbyhq.com/posting-api/job-board/{board}")
        jobs = [
            (job["title"], ashby_locations(job), job["jobUrl"])
            for job in data["jobs"]
            if job.get("isListed", True)
        ]
    elif parsed.hostname in GREENHOUSE_HOSTS:
        data = fetch(f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs")
        # absolute_url can point to the company's own site, so the link is built from the id.
        jobs = [
            (
                job["title"],
                (job.get("location") or {}).get("name") or "",
                f"https://boards.greenhouse.io/{board}/jobs/{job['id']}",
            )
            for job in data["jobs"]
        ]
    elif parsed.hostname in LEVER_HOSTS:
        data = fetch(f"https://{LEVER_HOSTS[parsed.hostname]}/v0/postings/{board}?mode=json")
        jobs = [(job["text"], lever_location(job), job["hostedUrl"]) for job in data]
    else:
        raise ValueError(f"unsupported board: {board_url}")

    return [
        (" ".join(title.split()), " ".join(location.split()), url)
        for title, location, url in jobs
        if TECHNICAL_TITLE.search(title)
    ]


def write_open_jobs(private_dir: Path = PRIVATE_DIR, fetch: FetchJson = fetch_json) -> None:
    open_jobs_file = private_dir / "open_jobs.txt"
    saved = {job_key(url) for url in read_urls(private_dir / "job_urls.txt")}
    picked = {job_key(url) for url in read_picked_urls(open_jobs_file)}

    lines = ["Change [ ] to [x] in the jobs you want to rate, then run save_jobs.", ""]
    for board_url in read_urls(private_dir / "boards.txt"):
        lines.append(f"## {board_url}")
        try:
            jobs = list_board(board_url, fetch)
        except (OSError, ValueError, KeyError) as error:
            # One broken board must not stop the others.
            print(f"ERROR {type(error).__name__}: {error}  ({board_url})")
            lines += ["(could not be read)", ""]
            continue
        new_jobs = [job for job in jobs if job_key(job[2]) not in saved]
        for title, location, url in sorted(new_jobs):
            mark = "x" if job_key(url) in picked else " "
            lines.append(f"[{mark}] {title} | {location or '?'} | {url}")
        lines.append("")
        print(f"{len(new_jobs):4} new jobs  {board_url}")

    open_jobs_file.write_text("\n".join(lines), encoding="utf-8")
    print(f"\nWritten to {open_jobs_file}")


if __name__ == "__main__":
    write_open_jobs()
