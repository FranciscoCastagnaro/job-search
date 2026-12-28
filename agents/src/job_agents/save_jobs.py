"""Save the text of job postings so they can be rated by hand.

Reads one URL per line from data/private/job_urls.txt and writes one file per
posting to data/private/jobs/. Supports Ashby, Greenhouse and Lever
links. The jobs
marked with [x] in data/private/open_jobs.txt (see list_jobs) are added first.

Run from agents/:  uv run python -m job_agents.save_jobs
"""

import csv
import html
import json
import re
import ssl
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.error import HTTPError
from urllib.parse import unquote, urlparse

import certifi

PRIVATE_DIR = Path(__file__).resolve().parents[3] / "data" / "private"
BLOCK_TAGS = {"p", "div", "br", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6"}

GREENHOUSE_HOSTS = {"boards.greenhouse.io", "job-boards.greenhouse.io"}

LEVER_HOSTS = {"jobs.lever.co": "api.lever.co", "jobs.eu.lever.co": "api.eu.lever.co"}
USER_AGENT = "job-search/0.1 (+https://github.com/FranciscoCastagnaro/job-search)"

FetchJson = Callable[[str], Any]


class JobNotFoundError(Exception):
    """The posting is not on the board, so it is probably closed."""


@dataclass
class Job:
    title: str
    location: str
    salary: str
    url: str
    text: str
    company: str = ""


def fetch_json(url: str) -> Any:
    return json.loads(fetch_bytes(url))


def fetch_bytes(url: str, limit: int = 20_000_000) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    # Some Python installs on macOS have no certificates of their own, so certifi's are used.
    context = ssl.create_default_context(cafile=certifi.where())
    with urllib.request.urlopen(request, timeout=30, context=context) as response:
        return response.read(limit)


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in BLOCK_TAGS:
            self.parts.append("\n- " if tag == "li" else "\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in BLOCK_TAGS and tag != "li":
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        self.parts.append(data)


def html_to_text(content: str) -> str:
    # Greenhouse sends the HTML escaped (&lt;p&gt;), so it is unescaped first.
    parser = _TextExtractor()
    parser.feed(html.unescape(content))
    parser.close()
    lines = [" ".join(line.split()) for line in "".join(parser.parts).splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def ashby_locations(job: dict) -> str:
    # Ashby keeps one main location and puts the others in a separate list.
    others = [place["location"] for place in job.get("secondaryLocations") or []]
    return "; ".join(place for place in [job.get("location"), *others] if place)


def get_ashby_job(board: str, job_id: str, fetch: FetchJson) -> Job:
    data = fetch(f"https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true")
    for job in data["jobs"]:
        if job["jobUrl"].rstrip("/").endswith(job_id):
            compensation = job.get("compensation") or {}
            return Job(
                title=job["title"].strip(),
                location=ashby_locations(job),
                salary=compensation.get("compensationTierSummary") or "",
                url=job["jobUrl"],
                text=job["descriptionPlain"].strip(),
                company=unquote(board),
            )
    raise JobNotFoundError


def get_greenhouse_job(board: str, job_id: str, fetch: FetchJson) -> Job:
    try:
        job = fetch(f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{job_id}")
    except HTTPError as error:
        if error.code == 404:
            raise JobNotFoundError from error
        raise
    return Job(
        title=job["title"].strip(),
        location=(job.get("location") or {}).get("name") or "",
        salary="",
        url=job["absolute_url"],
        text=html_to_text(job["content"]),
        company=job.get("company_name") or unquote(board),
    )


def get_lever_job(host: str, board: str, job_id: str, fetch: FetchJson) -> Job:
    try:
        job = fetch(f"https://{LEVER_HOSTS[host]}/v0/postings/{board}/{job_id}?mode=json")
    except HTTPError as error:
        if error.code == 404:
            raise JobNotFoundError from error
        raise
    # Lever keeps the requirements apart from the description, as lists with a title.
    lists = [f"{item['text']}\n{html_to_text(item['content'])}" for item in job.get("lists") or []]
    parts = [job.get("descriptionPlain") or "", *lists, job.get("additionalPlain") or ""]
    return Job(
        title=job["text"].strip(),
        location=lever_location(job),
        salary=job.get("salaryDescriptionPlain") or lever_salary(job.get("salaryRange")),
        url=job["hostedUrl"],
        text="\n\n".join(part.strip() for part in parts if part.strip()),
        company=unquote(board),
    )


def lever_location(job: dict) -> str:
    places = [(job.get("categories") or {}).get("location"), job.get("workplaceType")]
    return "; ".join(place for place in places if place)


def lever_salary(salary: dict | None) -> str:
    if not salary:
        return ""
    values = (salary.get(key) for key in ("currency", "min", "max", "interval"))
    return " ".join(str(value) for value in values if value is not None)


def get_job(url: str, fetch: FetchJson = fetch_json) -> Job:
    parsed = urlparse(url)
    parts = parsed.path.strip("/").split("/")
    if parsed.hostname == "jobs.ashbyhq.com" and len(parts) >= 2:
        return get_ashby_job(parts[0], parts[1], fetch)
    if parsed.hostname in GREENHOUSE_HOSTS and len(parts) == 3 and parts[1] == "jobs":
        return get_greenhouse_job(parts[0], parts[2], fetch)
    if parsed.hostname in LEVER_HOSTS and len(parts) >= 2:
        return get_lever_job(parsed.hostname, parts[0], parts[1], fetch)
    raise ValueError(f"unsupported link: {url}")


def to_markdown(job: Job) -> str:
    header = [f"# {job.title}", "", f"- Link: {job.url}", f"- Location: {job.location or '?'}"]
    if job.company:
        header.insert(2, f"- Company: {job.company}")
    if job.salary:
        header.append(f"- Salary: {job.salary}")
    return "\n".join([*header, "", job.text, ""])


def read_urls(path: Path) -> list[str]:
    return path.read_text(encoding="utf-8").split() if path.exists() else []


def read_picked_urls(path: Path) -> list[str]:
    """Return the links of the lines marked with [x]."""
    if not path.exists():
        return []
    lines = path.read_text(encoding="utf-8").splitlines()
    return [line.split()[-1] for line in lines if line.lower().startswith("[x]")]


def job_key(url: str) -> str:
    """Identify a job by its id, because the same link can be written in several ways."""
    return urlparse(url).path.rstrip("/").split("/")[-1].lower()


def add_picked_urls(private_dir: Path) -> None:
    urls_file = private_dir / "job_urls.txt"
    urls = read_urls(urls_file)
    known = {job_key(url) for url in urls}
    for url in read_picked_urls(private_dir / "open_jobs.txt"):
        if job_key(url) not in known:
            known.add(job_key(url))
            # Added at the end: the position of a link is the number of its job.
            urls.append(url)
    urls_file.write_text("".join(f"{url}\n" for url in urls), encoding="utf-8")


def save_jobs(private_dir: Path = PRIVATE_DIR, fetch: FetchJson = fetch_json) -> None:
    """Save every posting. Existing files and ratings are never overwritten."""
    jobs_dir = private_dir / "jobs"
    jobs_dir.mkdir(parents=True, exist_ok=True)
    add_picked_urls(private_dir)
    urls = read_urls(private_dir / "job_urls.txt")

    for number, url in enumerate(urls, start=1):
        job_id = f"{number:03}"
        if any(jobs_dir.glob(f"{job_id}-*.md")):
            print(f"{job_id}  already saved")
            continue
        try:
            job = get_job(url, fetch)
        except JobNotFoundError:
            print(f"{job_id}  closed: {url}")
            continue
        except (OSError, ValueError, KeyError) as error:
            # One broken link must not stop the others.
            print(f"{job_id}  ERROR {type(error).__name__}: {error}")
            continue
        slug = re.sub(r"[^a-z0-9]+", "-", job.title.lower()).strip("-")[:60]
        (jobs_dir / f"{job_id}-{slug}.md").write_text(to_markdown(job), encoding="utf-8")
        print(f"{job_id}  saved: {job.title}")

    add_missing_ratings(private_dir)


def add_missing_ratings(private_dir: Path) -> None:
    ratings_file = private_dir / "ratings.csv"
    if not ratings_file.exists():
        ratings_file.write_text("job_id,fit,interest,reason\n", encoding="utf-8")
    content = ratings_file.read_text(encoding="utf-8")
    known = {row["job_id"] for row in csv.DictReader(content.splitlines())}
    saved = sorted(path.name[:3] for path in (private_dir / "jobs").glob("*.md"))
    missing = [f"{job_id},,,\n" for job_id in saved if job_id not in known]
    if missing:
        separator = "" if content.endswith("\n") else "\n"
        ratings_file.write_text(content + separator + "".join(missing), encoding="utf-8")


if __name__ == "__main__":
    save_jobs()
