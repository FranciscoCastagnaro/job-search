"""Copy the private files into the database: CV, target, found jobs, decisions and tracker.

It can run again at any time: it adds what is missing and never overwrites a decision or an
application that was changed in the app.

Run from agents/:  uv run python -m job_agents.import_data
"""

import argparse
import json
import re
from collections import Counter
from collections.abc import Sequence
from pathlib import Path

from psycopg.types.json import Jsonb

from job_agents.db import Connection, connect, find_user
from job_agents.evaluator.rating import rate
from job_agents.evaluator.schema import Evaluation
from job_agents.save_jobs import PRIVATE_DIR, read_urls
from job_agents.search.decisions import read_decisions
from job_agents.search.pages import source_name, url_key
from job_agents.search.target import read_target

# How the tracker calls each status, and what it is here. None: decided not to apply.
TRACKER_STATUS = {
    "Sin enviar": "to_send",
    "Enviado": "sent",
    "Prueba técnica": "test",
    "Entrevista": "interview",
    "Oferta": "offer",
    "Cerrado": "closed",
    "No me gusto": None,
}
TRACKER_FIT = {"Alto": "high", "Medio": "medium", "Bajo": "low"}


def words(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.lower()))


def read_json(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def body(path: Path) -> str:
    """Return the text of a saved job, without the title and the list of data at the top."""
    text = path.read_text(encoding="utf-8")
    return re.sub(r"\A# .*\n\n(?:- .*\n)+\n?", "", text).strip()


def latest_evaluations(runs_dir: Path) -> dict[str, dict]:
    latest = {}
    for path in sorted(runs_dir.glob("*.json")):
        for entry in json.loads(path.read_text(encoding="utf-8"))["jobs"]:
            if entry["status"] == "ok":
                latest[entry["job_id"]] = entry["evaluation"]
    return latest


class Importer:
    def __init__(self, conn: Connection, user_id: str, private_dir: Path) -> None:
        self.conn = conn
        self.user_id = user_id
        self.dir = private_dir

    def run(self) -> None:
        self.add_profile()
        self.add_boards()
        self.add_found_jobs()
        self.add_tracker()
        self.add_runs()

    def add_profile(self) -> None:
        target = read_target(self.dir / "target.json")
        self.conn.execute(
            """insert into search_targets (user_id, goal, country, location, min_salary, exclude)
            values (%s, %s, %s, %s, %s, %s) on conflict (user_id) do nothing""",
            (
                self.user_id,
                target.goal,
                target.country,
                target.location,
                target.min_salary,
                target.exclude,
            ),
        )
        self.conn.execute(
            """insert into cvs (user_id, name, content, is_active)
            select %(user)s, 'Backend, English', %(cv)s, true
            where not exists (select from cvs where user_id = %(user)s)""",
            {"user": self.user_id, "cv": (self.dir / "cv.md").read_text(encoding="utf-8")},
        )

    def add_boards(self) -> None:
        for url in read_urls(self.dir / "boards.txt"):
            self.conn.execute(
                "insert into job_boards (url) values (%s) on conflict (url) do nothing", (url,)
            )

    def add_found_jobs(self) -> None:
        found_dir = self.dir / "found"
        evaluations = latest_evaluations(found_dir / "runs")
        decisions = read_decisions(found_dir)
        for job in read_json(found_dir / "found.json"):
            job_id = self.save_job(
                company=job["company"],
                title=job["title"],
                location=job["location"],
                salary=job["salary"],
                url=job["url"],
                key=job["key"],
                fingerprint=job["fingerprint"],
                description=body(found_dir / job["file"]),
                checked_at=job["confirmed_open"],
            )
            self.save_match(job_id)
            if job["id"] in evaluations:
                self.save_evaluation(job_id, evaluations[job["id"]])
            if job["id"] in decisions:
                item = decisions[job["id"]]
                liked = item.decision != "no"
                self.decide(job_id, "liked" if liked else "rejected", item.reason)
                if item.decision == "yes":
                    self.save_application(job_id, "to_send")

    def add_tracker(self) -> None:
        rows = read_json(self.dir / "tracker.json")
        is_first_time = not self.conn.execute(
            """select exists (select from applications where user_id = %s and status <> 'to_send')
              as found""",
            (self.user_id,),
        ).fetchone()["found"]
        saved = self.saved_postings()
        ids = []
        for row in rows:
            job_id = self.save_tracker_job(row, saved)
            ids.append(job_id)
            status = TRACKER_STATUS[row["status"]]
            self.decide(job_id, "liked" if status else "rejected", "")
            if status:
                self.save_application(job_id, status, row)
        if is_first_time:
            self.check_totals(rows, ids)

    def saved_postings(self) -> dict[str, tuple[str, dict | None]]:
        """Text and evaluation of the jobs that were saved from the tracker, by link."""
        evaluations = latest_evaluations(self.dir / "runs")
        postings = {}
        for number, url in enumerate(read_urls(self.dir / "job_urls.txt"), start=1):
            job_id = f"{number:03}"
            for path in (self.dir / "jobs").glob(f"{job_id}-*.md"):
                postings[url_key(url)] = (body(path), evaluations.get(job_id))
        return postings

    def save_tracker_job(self, row: dict, saved: dict[str, tuple[str, dict | None]]) -> int:
        key = url_key(row["url"])
        # A recruiter's board writes the company in the title: "Feltsense - AI Engineer".
        full_title = words(f"{row['company']} {row['title']}")
        existing = [
            job
            for job in self.conn.execute(
                """select jobs.id, title, url_key, coalesce(name, '') as company
                from matches join jobs on jobs.id = job_id
                left join companies on companies.id = company_id where user_id = %s""",
                (self.user_id,),
            )
            if job["url_key"] == key
            or full_title in (words(job["title"]), words(f"{job['company']} {job['title']}"))
        ]
        text, evaluation = saved.get(key, ("", None))
        if existing:
            job_id = existing[0]["id"]
            self.conn.execute(
                "update jobs set title = %s, company_id = %s, via_company_id = %s where id = %s",
                (row["title"], self.company(row["company"]), self.company(row["via"]), job_id),
            )
        else:
            job_id = self.save_job(
                company=row["company"],
                via=row["via"],
                title=row["title"],
                location=row["location"],
                salary=row["salary"],
                url=row["url"],
                key=key,
                fingerprint=words(f"{row['title']} {row['company']}"),
                description=text,
                posted_on=row["posted_on"],
            )
        self.save_match(job_id)
        if evaluation:
            self.save_evaluation(job_id, evaluation)
        # Only used if there is no evaluation yet. The tracker's fit was written by an AI.
        self.conn.execute(
            """update matches set fit = %s, evaluation = %s, evaluated_at = now()
            where user_id = %s and job_id = %s and evaluation is null""",
            (
                TRACKER_FIT[row["fit"]],
                Jsonb({"source": "tracker", "why": row["why"], "missing": row["missing"]}),
                self.user_id,
                job_id,
            ),
        )
        return job_id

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
                self.company(company),
                self.company(via),
                title,
                location,
                salary,
                url,
                source_name(url),
                key,
                fingerprint,
                description,
                checked_at,
                posted_on,
            ),
        ).fetchone()["id"]

    def save_match(self, job_id: int) -> None:
        self.conn.execute(
            "insert into matches (user_id, job_id) values (%s, %s) on conflict do nothing",
            (self.user_id, job_id),
        )

    def save_evaluation(self, job_id: int, data: dict) -> None:
        rating = rate(Evaluation.model_validate(data))
        self.conn.execute(
            """update matches set fit = %s, score = %s, reasons = %s, evaluation = %s,
              evaluated_at = now()
            where user_id = %s and job_id = %s""",
            (rating.fit, round(rating.score, 3), rating.reasons, Jsonb(data), self.user_id, job_id),
        )

    def decide(self, job_id: int, decision: str, reason: str) -> None:
        # Only if it is still pending: the app may already have a newer decision.
        self.conn.execute(
            """update matches set decision = %s, decision_reason = %s
            where user_id = %s and job_id = %s and decision = 'pending'""",
            (decision, reason, self.user_id, job_id),
        )

    def save_application(self, job_id: int, status: str, row: dict | None = None) -> None:
        row = row or {}
        reason = row.get("closed_reason", "unknown") if status == "closed" else None
        application = self.conn.execute(
            """insert into applications (user_id, job_id, status, closed_reason, next_step)
            values (%s, %s, %s, %s, %s) on conflict (user_id, job_id) do nothing returning id""",
            (self.user_id, job_id, status, reason, row.get("next_step", "")),
        ).fetchone()
        if not application:
            return
        for event in row.get("events", []):
            self.conn.execute(
                """insert into events (user_id, application_id, type, title, happens_at, ends_at)
                values (%s, %s, %s, %s, %s, %s)""",
                (
                    self.user_id,
                    application["id"],
                    event["type"],
                    event["title"],
                    event["happens_at"],
                    event.get("ends_at"),
                ),
            )
        for contact in row.get("contacts", []):
            self.conn.execute(
                """insert into contacts (user_id, application_id, name, role)
                values (%s, %s, %s, %s)""",
                (self.user_id, application["id"], contact["name"], contact.get("role", "")),
            )

    def check_totals(self, rows: list[dict], job_ids: list[int]) -> None:
        """Stop, and save nothing, if the totals are not the ones of the tracker."""
        expected = Counter(TRACKER_STATUS[row["status"]] or "rejected" for row in rows)
        actual = Counter(
            row["status"] or row["decision"]
            for row in self.conn.execute(
                """select status::text, decision::text from matches
                left join applications using (user_id, job_id)
                where user_id = %s and job_id = any(%s)""",
                (self.user_id, job_ids),
            )
        )
        if expected != actual:
            raise SystemExit(f"Nothing was saved. Tracker: {expected}. Database: {actual}.")
        print(f"The {len(rows)} rows of the tracker match: {dict(actual)}")

    def add_runs(self) -> None:
        folders = {"search": ["found/searches"], "evaluation": ["runs", "found/runs"]}
        for kind, names in folders.items():
            for path in [path for name in names for path in (self.dir / name).glob("*.json")]:
                log = json.loads(path.read_text(encoding="utf-8"))
                errors = len(log.get("errors", []))
                errors += sum(job["status"] == "error" for job in log.get("jobs", []))
                if kind == "evaluation":
                    # The complete answers are already saved with each match.
                    log["jobs"] = [
                        {key: value for key, value in job.items() if key != "evaluation"}
                        for job in log["jobs"]
                    ]
                self.conn.execute(
                    """insert into agent_runs (user_id, kind, model, spending_limit, spent,
                      error_count, log, started_at)
                    select %(user)s, %(kind)s, %(model)s, %(limit)s, %(spent)s, %(errors)s, %(log)s,
                      %(started)s::timestamptz
                    where not exists (select from agent_runs where user_id = %(user)s
                      and kind = %(kind)s and started_at = %(started)s::timestamptz)""",
                    {
                        "user": self.user_id,
                        "kind": kind,
                        "model": log["model"],
                        "limit": log["limit"],
                        "spent": log["spent"],
                        "errors": errors,
                        "log": Jsonb(log),
                        "started": log["started"],
                    },
                )


def print_summary(conn: Connection, user_id: str) -> None:
    row = conn.execute(
        """select count(*) as jobs, count(*) filter (where decision = 'pending') as pending,
          count(status) as applications,
          (select coalesce(sum(spent), 0) from agent_runs where user_id = %(user)s) as spent
        from matches left join applications using (user_id, job_id) where user_id = %(user)s""",
        {"user": user_id},
    ).fetchone()
    print(
        f"In the database: {row['jobs']} jobs, {row['pending']} to decide, "
        f"{row['applications']} applications, ${row['spent']:.2f} spent by the agents"
    )


def main(argv: Sequence[str] | None = None, private_dir: Path = PRIVATE_DIR) -> None:
    parser = argparse.ArgumentParser(prog="import", description="Copy the files to the database.")
    parser.add_argument("--email", help="whose data it is, if there are several users")
    args = parser.parse_args(argv)
    # Everything is saved at the end, when the block finishes without errors.
    with connect() as conn:
        user_id = find_user(conn, args.email)
        Importer(conn, user_id, private_dir).run()
        print_summary(conn, user_id)


if __name__ == "__main__":
    main()
