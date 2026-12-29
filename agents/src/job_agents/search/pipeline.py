"""The search itself: where to look, what to read and what to keep.

It does not know where the jobs are saved. That is the work of a Memory: the command saves them in
files, and the worker in the database.
"""

import json
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol
from urllib.parse import unquote

import anthropic

from job_agents.evaluator.claude import Budget, BudgetExceededError
from job_agents.list_jobs import list_board
from job_agents.progress import Progress
from job_agents.save_jobs import Job, JobNotFoundError
from job_agents.search.job_sites import JOB_SITES, make_keywords
from job_agents.search.pages import (
    FetchBytes,
    PageReader,
    UnreadablePageError,
    board_of,
    url_key,
    words,
)
from job_agents.search.target import Target
from job_agents.search.triage import Candidate, triage
from job_agents.search.web import ANGLES, search_round

# What the person reads while each round of ANGLES works.
ANGLE_NAMES = [
    "Thinking of every title this work can have",
    "Searching by technologies and tasks, without titles",
    "Searching local sites, in the language of the country",
    "Searching pages of companies that are hiring",
]


@dataclass
class Known:
    """What earlier searches already found."""

    boards: list[str]
    keys: set[str]
    jobs: set[str]


class Memory(Protocol):
    def save_boards(self, boards: list[str]) -> None: ...

    def save_job(self, job: Job, key: str, fingerprint: str) -> str | int | None:
        """Return the number of the job, or None if the person already has it."""


def fingerprint(job: Job) -> str:
    """The same job on two sites has different links but the same title and beginning."""
    return " ".join(words(f"{job.title} {job.text}").split()[:60])


def search_jobs(
    client: anthropic.Anthropic,
    model: str,
    cv: str,
    target: Target,
    known: Known,
    memory: Memory,
    budget: Budget,
    fetch: FetchBytes,
    progress: Progress,
    rounds: int = len(ANGLES),
    max_jobs: int = 30,
) -> dict[str, Any]:
    started = datetime.now()
    reader = PageReader(started.date(), fetch)
    log: dict[str, Any] = {
        "started": started.isoformat(timespec="seconds"),
        "model": model,
        "limit": budget.limit,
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
        progress.problem(f"{where}: {text}")

    # 1. Search the web.
    progress.stage("web")
    candidates: dict[str, Candidate] = {}
    boards = {board.lower(): board for board in known.boards}
    known_boards = len(boards)
    for number, angle in enumerate(ANGLES[:rounds], start=1):
        progress.now(ANGLE_NAMES[number - 1])
        try:
            result = search_round(
                client, model, cv, target, angle, log["queries"], budget, progress.query
            )
        except BudgetExceededError as error:
            report_error(f"search {number}", error)
            break
        except anthropic.AuthenticationError:
            raise  # Without a valid key nothing else can work.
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
        progress.note(f"Found {len(result.links)} useful links")

    # 2. Look at every opening of the companies known so far.
    progress.stage("companies")
    memory.save_boards(list(boards.values()))
    progress.note(f"Checking {len(boards)} companies, {len(boards) - known_boards} of them new")
    for board in boards.values():
        progress.now(f"Looking at the openings of {unquote(board.rsplit('/', 1)[-1])}")
        try:
            openings = list_board(board, lambda url: json.loads(fetch(url)))
        except (OSError, ValueError, KeyError) as error:
            report_error(board, error)
            continue
        for title, location, url in openings:
            # Replaces what the web search found: this one has the location.
            candidates[url_key(url)] = Candidate(title, location, url)

    # 3. Ask the job sites with an API. They return the complete job, so it is kept.
    progress.stage("sites")
    progress.now("Choosing words to search on job sites")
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
            progress.now(f"Asking {site} for {keyword}")
            try:
                jobs = search_site(keyword, target, fetch)
            except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
                report_error(f"{site}: {keyword}", error)
                break  # The site is failing: do not insist.
            for job in jobs:
                complete.setdefault(url_key(job.url), job)
        progress.note(f"{site} has {len(complete) - before} jobs for those words")
    for key, job in complete.items():
        candidates[key] = Candidate(job.title, job.location, job.url)

    # 4. Discard by title and location.
    progress.stage("choose")
    new = [candidate for key, candidate in candidates.items() if key not in known.keys]
    progress.now(f"Comparing {len(new)} new titles with the CV")
    try:
        chosen = triage(client, cv, target, new, budget, progress)
    except (BudgetExceededError, anthropic.APIConnectionError, anthropic.APIStatusError) as error:
        report_error("filter", error)
        chosen = []
    progress.note(f"{len(candidates)} jobs seen, {len(new)} new, {len(chosen)} worth reading")

    # 5. Read each one, confirm it is open and save it.
    progress.stage("read")
    for candidate in chosen:
        if len(log["saved"]) >= max_jobs:
            log["skipped"].append({"url": candidate.url, "reason": "over the maximum per run"})
            continue
        progress.now(f"Reading {candidate.title}")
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
        if mark in known.jobs:
            log["skipped"].append({"url": candidate.url, "reason": "duplicate"})
            continue
        known.jobs.add(mark)
        try:
            job_id = memory.save_job(job, url_key(candidate.url), mark)
        except ValueError as error:
            report_error(candidate.url, error)
            continue
        if job_id is None:
            log["skipped"].append({"url": candidate.url, "reason": "duplicate"})
            continue
        log["saved"].append(job_id)

    log["spent"] = round(budget.spent, 6)
    return log
