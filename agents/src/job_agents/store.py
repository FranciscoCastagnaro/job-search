"""Save jobs and evaluations in the database, for one person."""

from psycopg.types.json import Jsonb

from job_agents.db import Connection
from job_agents.evaluator.rating import Rating, rate
from job_agents.evaluator.schema import Evaluation
from job_agents.search.pages import source_name


def clean(text: str) -> str:
    """Postgres rejects some characters that a web page can have by mistake."""
    return text.replace("\0", "").encode("utf-8", "replace").decode("utf-8")


class JobStore:
    def __init__(self, conn: Connection, user_id: str) -> None:
        self.conn = conn
        self.user_id = user_id

    def company(self, name: str | None) -> int | None:
        if not name:
            return None
        self.conn.execute(
            "insert into companies (name) values (%s) on conflict (lower(name)) do nothing", (name,)
        )
        return self.conn.execute(
            "select id from companies where lower(name) = lower(%s)", (name,)
        ).fetchone()["id"]

    def save_job(
        self,
        *,
        company: str,
        title: str,
        location: str,
        salary: str,
        url: str,
        key: str,
        fingerprint: str,
        description: str,
        via: str | None = None,
        checked_at: str | None = None,
        posted_on: str | None = None,
    ) -> int:
        return self.conn.execute(
            """insert into jobs (company_id, via_company_id, title, location, salary, url, source,
              url_key, fingerprint, description, last_checked_at, posted_on)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
              coalesce(%s::timestamptz, now()), %s)
            on conflict (url_key) do update set
              last_checked_at = greatest(jobs.last_checked_at, excluded.last_checked_at)
            returning id""",
            (
                self.company(clean(company)),
                self.company(via),
                clean(title),
                clean(location),
                clean(salary),
                url,
                source_name(url),
                key,
                fingerprint,
                clean(description),
                checked_at,
                posted_on,
            ),
        ).fetchone()["id"]

    def save_match(self, job_id: int) -> None:
        self.conn.execute(
            "insert into matches (user_id, job_id) values (%s, %s) on conflict do nothing",
            (self.user_id, job_id),
        )

    def save_evaluation(self, job_id: int, data: dict) -> Rating:
        rating = rate(Evaluation.model_validate(data))
        self.conn.execute(
            """update matches set fit = %s, score = %s, reasons = %s, evaluation = %s,
              evaluated_at = now()
            where user_id = %s and job_id = %s""",
            (rating.fit, round(rating.score, 3), rating.reasons, Jsonb(data), self.user_id, job_id),
        )
        return rating
