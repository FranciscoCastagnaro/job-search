"""Read a job from any site and confirm that it is still open.

Most job sites describe each job in a standard hidden block (schema.org JobPosting), because
Google asks for it. Reading that block works on sites this program has never seen.
"""

import ipaddress
import json
import re
from collections.abc import Callable
from datetime import date
from html.parser import HTMLParser
from typing import Any
from urllib.error import HTTPError
from urllib.parse import parse_qsl, urlencode, urlparse
from urllib.robotparser import RobotFileParser

from job_agents.save_jobs import (
    GREENHOUSE_HOSTS,
    LEVER_HOSTS,
    USER_AGENT,
    Job,
    JobNotFoundError,
    fetch_bytes,
    get_job,
    html_to_text,
)

FetchBytes = Callable[[str], bytes]
# Parameters that say where a visitor came from, not which job it is.
TRACKING = ("utm_", "ref", "source", "src", "gh_src", "lever-source", "trk")
MIN_TEXT = 200


class UnreadablePageError(Exception):
    """The page cannot be read, or does not say enough to know that the job is open."""


def board_of(url: str) -> str | None:
    """Return the company's board, if the link is from a system with a public API."""
    parsed = urlparse(url)
    company = parsed.path.strip("/").split("/")[0]
    known = {"jobs.ashbyhq.com", *GREENHOUSE_HOSTS, *LEVER_HOSTS}
    if parsed.hostname not in known or not company or company == "embed":
        return None
    host = "boards.greenhouse.io" if parsed.hostname in GREENHOUSE_HOSTS else parsed.hostname
    return f"https://{host}/{company}"


def source_name(url: str) -> str:
    host = (urlparse(url).hostname or "").removeprefix("www.")
    return {"getonbrd.com": "Get on Board", "himalayas.app": "Himalayas"}.get(host, host)


def url_key(url: str) -> str:
    """Return the same text for links that lead to the same job."""
    parsed = urlparse(url)
    parts = parsed.path.strip("/").split("/")
    if source_name(url) == "Get on Board":
        # The same job has one path for each language and category.
        return f"getonbrd.com/{parts[-1]}".lower()
    board = board_of(url)
    if board and len(parts) > 1:
        job_id = parts[2] if parsed.hostname in GREENHOUSE_HOSTS and len(parts) > 2 else parts[1]
        return f"{board}/{job_id}".lower()
    query = [(key, value) for key, value in parse_qsl(parsed.query) if not is_tracking(key)]
    host = (parsed.hostname or "").removeprefix("www.")
    return f"{host}/{'/'.join(parts)}?{urlencode(sorted(query))}".rstrip("?").lower()


def words(text: str) -> str:
    """The words of a text, to compare it with another one."""
    return " ".join(re.findall(r"\w+", text.lower()))


def is_tracking(key: str) -> bool:
    return key.lower().startswith("utm_") or key.lower() in TRACKING


def is_public(url: str) -> bool:
    """Links come from the internet: never open one that points to a private network."""
    parsed = urlparse(url)
    host = parsed.hostname or ""
    if parsed.scheme != "https" or "." not in host or host.endswith((".local", ".internal")):
        return False
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return True
    return False


class _JobBlocks(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.blocks: list[str] = []
        self._inside = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        kind = (dict(attrs).get("type") or "").lower()
        self._inside = tag == "script" and "ld+json" in kind
        if self._inside:
            self.blocks.append("")

    def handle_endtag(self, tag: str) -> None:
        self._inside = False

    def handle_data(self, data: str) -> None:
        if self._inside:
            self.blocks[-1] += data


def as_list(value: Any) -> list:
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def find_postings(page: str) -> list[dict]:
    parser = _JobBlocks()
    parser.feed(page)
    postings = []
    for block in parser.blocks:
        try:
            data = json.loads(block, strict=False)
        except ValueError:
            continue
        for item in as_list(data):
            if isinstance(item, dict):
                nested = [entry for entry in as_list(item.get("@graph")) if isinstance(entry, dict)]
                postings += [
                    entry
                    for entry in [item, *nested]
                    if "JobPosting" in as_list(entry.get("@type"))
                ]
    return postings


def _name(value: Any) -> str:
    return str(value.get("name") or "") if isinstance(value, dict) else str(value or "")


def posting_location(posting: dict) -> str:
    places = []
    if "TELECOMMUTE" in as_list(posting.get("jobLocationType")):
        places.append("Remote")
    places += [_name(place) for place in as_list(posting.get("applicantLocationRequirements"))]
    for place in as_list(posting.get("jobLocation")):
        address = place.get("address") if isinstance(place, dict) else place
        if isinstance(address, dict):
            keys = ("addressLocality", "addressRegion", "addressCountry")
            address = ", ".join(_name(address.get(key)) for key in keys if address.get(key))
        places.append(str(address or ""))
    return "; ".join(dict.fromkeys(place for place in places if place))


def posting_salary(posting: dict) -> str:
    salary = posting.get("baseSalary")
    if not isinstance(salary, dict):
        return ""
    value = salary.get("value")
    if not isinstance(value, dict):
        value = {"value": value}
    amounts = [value.get("minValue"), value.get("maxValue")]
    amounts = [amount for amount in amounts if amount] or [value.get("value")]
    if not amounts[0]:
        return ""
    amount = " - ".join(str(amount) for amount in amounts)
    return " ".join(filter(None, [salary.get("currency"), amount, value.get("unitText")]))


def job_from_page(page: str, url: str, today: date) -> Job:
    postings = find_postings(page)
    if len(postings) != 1:
        reason = "has several jobs" if postings else "has no job data"
        raise UnreadablePageError(f"the page {reason}")
    posting = postings[0]
    text = html_to_text(str(posting.get("description") or ""))
    if len(text) < MIN_TEXT:
        raise UnreadablePageError("the page has almost no description")
    valid_through = str(posting.get("validThrough") or "")[:10]
    try:
        if valid_through and date.fromisoformat(valid_through) < today:
            raise JobNotFoundError
    except ValueError:
        pass  # Not a date: the site does not say when it closes.
    return Job(
        title=html_to_text(str(posting.get("title") or "")) or "Untitled",
        location=posting_location(posting),
        salary=posting_salary(posting),
        url=url,
        text=text,
        company=_name(posting.get("hiringOrganization")),
    )


class PageReader:
    def __init__(self, today: date, fetch: FetchBytes = fetch_bytes) -> None:
        self.today = today
        self.fetch = fetch
        self._robots: dict[str, RobotFileParser] = {}

    def read(self, url: str) -> Job:
        """Return an open job. Raises JobNotFoundError if it is closed."""
        if not is_public(url):
            raise UnreadablePageError("not a public https link")
        if board_of(url):
            return get_job(url, lambda api_url: json.loads(self.fetch(api_url)))
        if not self._is_allowed(url):
            raise UnreadablePageError("the site does not allow automated reading (robots.txt)")
        try:
            page = self.fetch(url).decode("utf-8", errors="replace")
        except HTTPError as error:
            if error.code in (404, 410):
                raise JobNotFoundError from error
            raise
        return job_from_page(page, url, self.today)

    def _is_allowed(self, url: str) -> bool:
        host = urlparse(url).netloc
        if host not in self._robots:
            rules = RobotFileParser()
            try:
                rules.parse(
                    self.fetch(f"https://{host}/robots.txt").decode(errors="replace").splitlines()
                )
            except HTTPError as error:
                # Without a robots.txt everything is allowed. Any other error is a "no".
                rules.parse([] if error.code in (404, 410) else ["User-agent: *", "Disallow: /"])
            self._robots[host] = rules
        return self._robots[host].can_fetch(USER_AGENT, url)
