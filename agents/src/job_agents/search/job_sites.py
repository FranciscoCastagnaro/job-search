"""Search job sites that offer a public API. They return the complete job, still open.

Get on Board: https://www.getonbrd.com/api-doc.html
Himalayas:    https://himalayas.app/docs/remote-jobs-api
Both ask to be named as the source, and to send people to their own page to apply.
"""

import json
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any
from urllib.parse import urlencode

import anthropic
from anthropic import transform_schema
from pydantic import BaseModel, ConfigDict, ValidationError

from job_agents.evaluator.claude import Budget, price
from job_agents.save_jobs import Job, html_to_text
from job_agents.search.pages import FetchBytes
from job_agents.search.target import Target, describe

MODEL = "claude-haiku-5-5"
MAX_OUTPUT_TOKENS = 4_000
MAX_KEYWORDS = 8

SYSTEM = f"""\
Write up to {MAX_KEYWORDS} searches for the search box of a job site, to find jobs for this \
person. Each one has one to three words: a technology they know well, or a title they could have. \
Make them different from each other. Use English, and also the language of their country when \
jobs there are published in it."""


class Keywords(BaseModel):
    model_config = ConfigDict(extra="forbid")

    keywords: list[str]


def make_keywords(
    client: anthropic.Anthropic, cv: str, target: Target, budget: Budget
) -> list[str]:
    message = f"<cv>\n{cv}\n</cv>\n\n<target>\n{describe(target)}\n</target>"
    budget.check(price(MODEL, len((SYSTEM + message).encode()) + 2_000, MAX_OUTPUT_TOKENS))
    response = client.messages.create(
        model=MODEL,
        max_tokens=MAX_OUTPUT_TOKENS,
        system=SYSTEM,
        messages=[{"role": "user", "content": message}],
        output_config={"format": {"type": "json_schema", "schema": transform_schema(Keywords)}},
    )
    budget.spent += price(MODEL, response.usage.input_tokens, response.usage.output_tokens)
    text = "".join(block.text for block in response.content if block.type == "text")
    try:
        found = Keywords.model_validate(json.loads(text)).keywords
    except (ValueError, ValidationError) as error:
        raise ValueError("the keywords are not valid") from error
    return list(dict.fromkeys(word.strip() for word in found if word.strip()))[:MAX_KEYWORDS]


def search_get_on_board(keyword: str, target: Target, fetch: FetchBytes) -> list[Job]:
    query = urlencode({"query": keyword, "per_page": 50, "expand[]": "company"})
    data = json.loads(fetch(f"https://www.getonbrd.com/api/v0/search/jobs?{query}"))
    return [_get_on_board_job(item) for item in data["data"]]


def _get_on_board_job(item: dict) -> Job:
    job = item["attributes"]
    company = ((job.get("company") or {}).get("data") or {}).get("attributes") or {}
    modality = str(job.get("remote_modality") or "").replace("_", " ")
    sections = [
        ("", job.get("description")),
        ("About the project", job.get("projects")),
        (job.get("functions_headline") or "Functions", job.get("functions")),
        (job.get("desirable_headline") or "Desirable", job.get("desirable")),
        (job.get("benefits_headline") or "Benefits", job.get("benefits")),
    ]
    text = [f"{title}\n{html_to_text(content)}".strip() for title, content in sections if content]
    return Job(
        title=job["title"].strip(),
        location="; ".join([*(job.get("countries") or []), *([modality] if modality else [])]),
        salary=_range("USD", job.get("min_salary"), job.get("max_salary"), "per month"),
        url=item["links"]["public_url"],
        text="\n\n".join(text),
        company=company.get("name") or "",
    )


def search_himalayas(keyword: str, target: Target, fetch: FetchBytes) -> list[Job]:
    query = urlencode({"q": keyword, "country": target.country, "sort": "recent"})
    data = json.loads(fetch(f"https://himalayas.app/jobs/api/search?{query}"))
    return [
        _himalayas_job(job)
        for job in data["jobs"]
        if not _is_past(job.get("expiryDate"), datetime.now(UTC).date())
    ]


def _himalayas_job(job: dict) -> Job:
    places = [
        str(place.get("name") or "") if isinstance(place, dict) else str(place)
        for place in job.get("locationRestrictions") or []
    ]
    return Job(
        title=job["title"].strip(),
        location="; ".join(["Remote", *(places or ["worldwide"])]),
        salary=_range(job.get("currency") or "", job.get("minSalary"), job.get("maxSalary"), ""),
        url=job["applicationLink"],
        text=html_to_text(job["description"]),
        company=job.get("companyName") or "",
    )


def _is_past(timestamp: Any, today: date) -> bool:
    if not isinstance(timestamp, int | float) or timestamp <= 0:
        return False
    return datetime.fromtimestamp(timestamp, UTC).date() < today


def _range(currency: str, low: Any, high: Any, period: str) -> str:
    amounts = " - ".join(f"{amount:,}" for amount in (low, high) if amount)
    return " ".join(part for part in (currency, amounts, period) if part) if amounts else ""


JOB_SITES: dict[str, Callable[[str, Target, FetchBytes], list[Job]]] = {
    "Get on Board": search_get_on_board,
    "Himalayas": search_himalayas,
}
