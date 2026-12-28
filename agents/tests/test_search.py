import json
from datetime import date
from pathlib import Path
from types import SimpleNamespace as Block
from urllib.error import HTTPError

import pytest

from job_agents.evaluator.claude import Budget
from job_agents.evaluator.ranking import already_evaluated, write_ranking
from job_agents.save_jobs import JobNotFoundError, get_job
from job_agents.search.__main__ import run
from job_agents.search.pages import PageReader, UnreadablePageError, is_public, url_key
from job_agents.search.target import Target
from job_agents.search.triage import Candidate, triage
from job_agents.search.web import search_round

TODAY = date(2027, 1, 10)
MODEL = "claude-sonnet-5-6"
TARGET = Target(goal="Backend work", country="AR", location="Remote")
DESCRIPTION = "We build payment APIs with Python and Django. " * 8


def page(**changes: object) -> bytes:
    posting = {
        "@type": "JobPosting",
        "title": "Backend Engineer",
        "description": f"&lt;p&gt;{DESCRIPTION}&lt;/p&gt;",
        "hiringOrganization": {"@type": "Organization", "name": "Acme"},
        "jobLocationType": "TELECOMMUTE",
        "applicantLocationRequirements": [{"@type": "Country", "name": "Argentina"}],
        "baseSalary": {
            "currency": "USD",
            "value": {"minValue": 3000, "maxValue": 5000, "unitText": "MONTH"},
        },
    } | changes
    block = json.dumps(
        {"@context": "https://schema.org", "@graph": [{"@type": "WebSite"}, posting]}
    )
    return f'<html><script type="application/ld+json">{block}</script></html>'.encode()


class Site:
    """A small invented internet: {url: content}. Anything else is a 404."""

    def __init__(self, pages: dict[str, object]) -> None:
        self.pages = pages
        self.opened: list[str] = []

    def __call__(self, url: str) -> bytes:
        self.opened.append(url)
        content = self.pages.get(url)
        if content is None:
            raise HTTPError(url, 404, "Not Found", None, None)
        if isinstance(content, Exception):
            raise content
        return content if isinstance(content, bytes) else json.dumps(content).encode()


# Reading pages


def test_reads_a_job_from_an_unknown_site() -> None:
    job = PageReader(TODAY, Site({"https://jobs.example.com/1": page()})).read(
        "https://jobs.example.com/1"
    )
    assert (job.title, job.company) == ("Backend Engineer", "Acme")
    assert job.location == "Remote; Argentina"
    assert job.salary == "USD 3000 - 5000 MONTH"
    assert "Python and Django" in job.text


@pytest.mark.parametrize("site", [{}, {"https://x.com/1": page(validThrough="2027-01-09")}])
def test_missing_and_expired_jobs_are_closed(site: dict) -> None:
    with pytest.raises(JobNotFoundError):
        PageReader(TODAY, Site(site)).read("https://x.com/1")


@pytest.mark.parametrize("closes", ["2027-01-10T23:59:00Z", "soon", "", None])
def test_a_job_that_closes_today_or_does_not_say_when_is_open(closes: object) -> None:
    site = Site({"https://x.com/1": page(validThrough=closes)})
    assert PageReader(TODAY, site).read("https://x.com/1").title == "Backend Engineer"


@pytest.mark.parametrize("content", [b"<html>Great jobs!</html>", page(description="Short")])
def test_a_page_without_enough_data_is_not_accepted_as_open(content: bytes) -> None:
    with pytest.raises(UnreadablePageError):
        PageReader(TODAY, Site({"https://x.com/1": content})).read("https://x.com/1")


def test_respects_robots_txt() -> None:
    robots = b"User-agent: *\nDisallow: /private/"
    site = Site({"https://x.com/robots.txt": robots, "https://x.com/private/1": page()})
    with pytest.raises(UnreadablePageError, match="robots"):
        PageReader(TODAY, site).read("https://x.com/private/1")
    assert "https://x.com/private/1" not in site.opened


@pytest.mark.parametrize(
    "url",
    ["http://x.com/1", "https://localhost/1", "https://192.168.0.1/1", "https://db.internal/1"],
)
def test_never_opens_private_addresses(url: str) -> None:
    assert not is_public(url)


def test_reads_lever_jobs_with_their_requirements() -> None:
    api = {
        "https://api.lever.co/v0/postings/acme/abc?mode=json": {
            "text": "Backend Engineer",
            "categories": {"location": "Buenos Aires"},
            "workplaceType": "remote",
            "hostedUrl": "https://jobs.lever.co/acme/abc",
            "descriptionPlain": "About us",
            "lists": [{"text": "You have", "content": "<li>Django</li>"}],
        }
    }
    site = Site(api)
    job = get_job("https://jobs.lever.co/acme/abc", lambda url: json.loads(site(url)))
    assert job.location == "Buenos Aires; remote"
    assert "You have\n- Django" in job.text


# Same link


@pytest.mark.parametrize(
    ("one", "other"),
    [
        ("https://www.x.com/jobs/1/?utm_source=a", "https://x.com/jobs/1"),
        ("https://jobs.ashbyhq.com/Acme/a1/application", "https://jobs.ashbyhq.com/acme/A1"),
        (
            "https://boards.greenhouse.io/a/jobs/1",
            "https://job-boards.greenhouse.io/a/jobs/1?gh_src=z",
        ),
    ],
)
def test_links_to_the_same_job_have_the_same_key(one: str, other: str) -> None:
    assert url_key(one) == url_key(other)


def test_the_id_in_the_link_is_kept() -> None:
    assert url_key("https://x.com/apply?id=1") != url_key("https://x.com/apply?id=2")


# Searching


def usage(searches: int = 0) -> Block:
    return Block(
        input_tokens=1_000,
        output_tokens=1_000,
        server_tool_use=Block(web_search_requests=searches),
    )


def web_answer(results: list[str], links: list[str], kind: str = "job") -> Block:
    text = json.dumps({"links": [{"url": url, "title": "Backend", "kind": kind} for url in links]})
    return Block(
        content=[
            Block(type="server_tool_use", input={"query": "django remote"}),
            Block(type="web_search_tool_result", content=[Block(url=url) for url in results]),
            Block(type="text", text=text),
        ],
        stop_reason="end_turn",
        usage=usage(1),
    )


def triage_answer(*choices: tuple[int, str]) -> Block:
    text = json.dumps({"choices": [{"number": n, "interest": i} for n, i in choices]})
    return Block(content=[Block(type="text", text=text)], stop_reason="end_turn", usage=usage())


class FakeClient:
    def __init__(self, *answers: object) -> None:
        self.answers = list(answers)
        self.requests: list[dict] = []
        self.messages = Block(create=self.create)

    def create(self, **request: object) -> object:
        self.requests.append(request)
        return self.answers.pop(0)


def test_links_that_were_not_in_the_results_are_rejected() -> None:
    client = FakeClient(
        web_answer(["https://x.com/1"], ["https://x.com/1", "https://x.com/made-up"])
    )
    budget = Budget(5)
    result = search_round(client, MODEL, "CV", TARGET, "Titles", [], budget)
    assert [link.url for link in result.links] == ["https://x.com/1"]
    assert result.invented == ["https://x.com/made-up"]
    assert budget.spent == pytest.approx(0.012 + 0.01)  # tokens and one search


def test_a_paused_search_continues_and_keeps_its_results() -> None:
    paused = web_answer(["https://x.com/1"], [])
    paused.stop_reason = "pause_turn"
    client = FakeClient(paused, web_answer([], ["https://x.com/1"]))
    result = search_round(client, MODEL, "CV", TARGET, "Titles", [], Budget(5))
    assert [link.url for link in result.links] == ["https://x.com/1"]
    assert client.requests[1]["messages"][-1]["role"] == "assistant"


def test_the_filter_puts_strong_jobs_first_and_ignores_unknown_numbers() -> None:
    jobs = [Candidate(f"Job {n}", "", f"https://x.com/{n}") for n in (1, 2, 3)]
    client = FakeClient(triage_answer((1, "maybe"), (3, "strong"), (99, "strong")))
    assert triage(client, "CV", TARGET, jobs, Budget(5)) == [jobs[2], jobs[0]]


def test_if_the_filter_fails_no_job_is_lost() -> None:
    broken = Block(content=[], stop_reason="max_tokens", usage=usage())
    jobs = [Candidate("Job", "", "https://x.com/1")]
    assert triage(FakeClient(broken), "CV", TARGET, jobs, Budget(5)) == jobs


# A complete search

ASHBY_API = "https://api.ashbyhq.com/posting-api/job-board/acme"
ASHBY_JOB = {
    "title": "AI Engineer",
    "location": "LATAM",
    "jobUrl": "https://jobs.ashbyhq.com/acme/a1",
    "descriptionPlain": "Agents with Python",
}


@pytest.fixture
def private_dir(tmp_path: Path) -> Path:
    (tmp_path / "cv.md").write_text("Django")
    (tmp_path / "target.json").write_text(TARGET.model_dump_json())
    (tmp_path / "boards.txt").write_text("https://jobs.lever.co/broken\n")
    return tmp_path


def search(private_dir: Path) -> dict:
    site = Site(
        {
            "https://x.com/1": page(),
            "https://copy.com/9": page(),  # the same job on another site
            "https://x.com/old": page(validThrough="2020-01-01"),
            "https://api.lever.co/v0/postings/broken?mode=json": OSError("down"),
            ASHBY_API: {"jobs": [ASHBY_JOB]},
            f"{ASHBY_API}?includeCompensation=true": {"jobs": [ASHBY_JOB]},
        }
    )
    links = ["https://x.com/1", "https://copy.com/9", "https://x.com/old", ASHBY_JOB["jobUrl"]]
    client = FakeClient(
        web_answer(links, links), triage_answer(*((n, "strong") for n in range(1, 5)))
    )
    return run(client, MODEL, 5, rounds=1, max_jobs=10, private_dir=private_dir, fetch=site)


def test_searching_twice_adds_no_duplicates(private_dir: Path) -> None:
    first = search(private_dir)
    assert first["saved"] == ["001", "002"]
    assert first["closed"] == ["https://x.com/old"]
    assert [item["reason"] for item in first["skipped"]] == ["duplicate"]

    assert search(private_dir)["saved"] == []
    assert len(json.loads((private_dir / "found" / "found.json").read_text())) == 2


def test_a_broken_source_is_logged_and_the_others_finish(private_dir: Path) -> None:
    log = search(private_dir)
    assert [error["where"] for error in log["errors"]] == ["https://jobs.lever.co/broken"]
    assert log["saved"]


def test_new_companies_are_remembered(private_dir: Path) -> None:
    search(private_dir)
    boards = (private_dir / "boards.txt").read_text().split()
    assert boards == ["https://jobs.lever.co/broken", "https://jobs.ashbyhq.com/acme"]


def test_the_ranking_puts_the_best_first(private_dir: Path) -> None:
    search(private_dir)
    found = private_dir / "found"
    (found / "runs").mkdir()
    evaluation = {"requirements": [], "blockers": []}
    jobs = [
        {"job_id": "001", "status": "ok", "fit": "low", "score": 0.9, "evaluation": evaluation},
        {"job_id": "002", "status": "ok", "fit": "high", "score": 0.7, "evaluation": evaluation},
    ]
    (found / "runs" / "1.json").write_text(json.dumps({"jobs": jobs}))
    assert already_evaluated(found) == {"001", "002"}
    text = write_ranking(found).read_text()
    assert text.index("AI Engineer") < text.index("Backend Engineer")
