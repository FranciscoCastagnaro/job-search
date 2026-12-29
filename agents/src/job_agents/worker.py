"""Wait for searches started from the app, do them, and tell the app what is happening.

Run from agents/ and leave it open:  uv run python -m job_agents.worker
Stop it with Ctrl+C. It needs ANTHROPIC_API_KEY. Only one can run at a time.
"""

import os
import threading
import time
from contextlib import suppress
from datetime import date
from typing import Any

import anthropic
import psycopg
from psycopg.types.json import Jsonb

from job_agents.db import Connection, connect
from job_agents.evaluator.claude import Budget, BudgetExceededError, evaluate
from job_agents.progress import Progress
from job_agents.save_jobs import Job, to_markdown
from job_agents.search.pages import FetchBytes, fetch_bytes, words
from job_agents.search.pipeline import Known, search_jobs
from job_agents.search.target import Target
from job_agents.store import JobStore, clean

MODEL = "claude-sonnet-5-6"
# The rest of the money is for evaluating: jobs without an evaluation are not useful.
SEARCH_SHARE = 0.6
MOST_RECENT_OPINIONS = 40
WAIT_SECONDS = 2
HEARTBEAT_SECONDS = 5
# Any number, always the same: Postgres gives this lock to one worker only. It belongs to the
# connection, so it does not work through a pooler in transaction mode.
LOCK = 7_301_945


class StopRequestedError(Exception):
    """The person pressed Stop."""


class DatabaseProgress(Progress):
    """Writes what the agents do in agent_log and agent_runs, where the app reads it."""

    def __init__(self, conn: Connection, run_id: int, user_id: str, budget: Budget) -> None:
        self.conn = conn
        self.run_id = run_id
        self.user_id = user_id
        self.budget = budget
        self.agent = "search"

    def update(self, **values: object) -> None:
        """Save these columns of the run, and stop here if the person asked for it."""
        values = {"spent": round(self.budget.spent, 6)} | values
        columns = ", ".join(f"{name} = %({name})s" for name in values)
        run = self.conn.execute(
            f"update agent_runs set {columns} where id = %(run_id)s returning stop_requested",
            values | {"run_id": self.run_id},
        ).fetchone()
        if run is None or run["stop_requested"]:
            raise StopRequestedError

    def write(self, kind: str, text: str, job_id: int | None = None) -> None:
        self.conn.execute(
            """insert into agent_log (run_id, user_id, agent, kind, text, job_id)
            values (%s, %s, %s, %s, %s, %s)""",
            (self.run_id, self.user_id, self.agent, kind, clean(text)[:500], job_id),
        )
        print(f"  {kind}: {text}")

    def stage(self, name: str) -> None:
        self.write("stage", name)

    def now(self, text: str) -> None:
        self.update(activity=clean(text)[:300])

    def query(self, text: str) -> None:
        self.write("query", text)
        self.update()

    def note(self, text: str) -> None:
        self.write("note", text)
        self.update()

    def problem(self, text: str) -> None:
        self.write("problem", text)
        self.conn.execute(
            "update agent_runs set error_count = error_count + 1 where id = %s", (self.run_id,)
        )


class DatabaseMemory(JobStore):
    """Saves each job when it is found, so stopping in the middle loses nothing."""

    def __init__(self, conn: Connection, user_id: str, progress: DatabaseProgress) -> None:
        super().__init__(conn, user_id)
        self.progress = progress
        self.saved = 0

    def known(self) -> Known:
        jobs = self.conn.execute(
            """select url_key, fingerprint from matches join jobs on jobs.id = job_id
            where user_id = %s""",
            (self.user_id,),
        ).fetchall()
        boards = self.conn.execute("select url from job_boards order by id").fetchall()
        return Known(
            boards=[board["url"] for board in boards],
            keys={job["url_key"] for job in jobs},
            jobs={job["fingerprint"] for job in jobs},
        )

    def opinions(self) -> str:
        """Say in words what they thought of earlier jobs, the most recent at the end."""
        jobs = self.conn.execute(
            """select title, coalesce(name, '?') as company, decision::text, decision_reason
            from matches join jobs on jobs.id = job_id
            left join companies on companies.id = company_id
            where user_id = %s and decision <> 'pending'
            order by decided_at desc nulls last limit %s""",
            (self.user_id, MOST_RECENT_OPINIONS),
        ).fetchall()
        return "\n".join(
            f"- {'Rejected' if job['decision'] == 'rejected' else 'Liked'} {job['title']} "
            f"({job['company']}): {job['decision_reason'] or 'no reason given'}"
            for job in reversed(jobs)
        )

    def save_boards(self, boards: list[str]) -> None:
        for url in boards:
            self.conn.execute(
                "insert into job_boards (url) values (%s) on conflict (url) do nothing", (url,)
            )

    def save_job(self, job: Job, key: str, fingerprint: str) -> int | None:
        if self.has_same_opening(job):
            return None
        try:
            with self.conn.transaction():
                job_id = super().save_job(
                    company=job.company,
                    title=job.title,
                    location=job.location,
                    salary=job.salary,
                    url=job.url,
                    key=key,
                    fingerprint=fingerprint,
                    description=job.text,
                )
                self.save_match(job_id)
        except (psycopg.IntegrityError, psycopg.DataError) as error:
            raise ValueError(f"the database rejected it: {error}") from error
        self.saved += 1
        self.progress.write("job", f"{job.title}, {job.company or 'unknown company'}", job_id)
        self.progress.update(jobs_found=self.saved)
        return job_id

    def has_same_opening(self, job: Job) -> bool:
        """The same open job, published by the company and by a recruiter with another link."""
        names = {words(job.title), words(f"{job.company} {job.title}")}
        return any(
            words(f"{row['company']} {row['title']}") in names
            for row in self.conn.execute(
                """select title, name as company from matches join jobs on jobs.id = job_id
                join companies on companies.id = company_id where user_id = %s and is_open""",
                (self.user_id,),
            )
        )


def run_search(
    conn: Connection,
    run: dict[str, Any],
    client: anthropic.Anthropic,
    fetch: FetchBytes = fetch_bytes,
) -> str:
    """Do one search and evaluate what it found. Return how it ended."""
    user_id = str(run["user_id"])
    limit = float(run["spending_limit"])
    budget = Budget(limit * SEARCH_SHARE)
    progress = DatabaseProgress(conn, run["id"], user_id, budget)
    memory = DatabaseMemory(conn, user_id, progress)
    status, log = "failed", {}
    try:
        cv, target = read_profile(conn, user_id)
        target = target.model_copy(update={"earlier_decisions": memory.opinions()})
        log = search_jobs(
            client, MODEL, cv, target, memory.known(), memory, budget, fetch, progress
        )
        budget.limit = limit
        progress.agent = "evaluation"
        evaluate_jobs(conn, client, cv, memory, budget, progress)
        status = "done"
    except StopRequestedError:
        status = "stopped"
        progress.write("note", "You stopped it. What was already found is saved.")
    except KeyboardInterrupt:
        status = "stopped"
        progress.write("problem", "The worker was closed in the middle of the search.")
        raise
    except anthropic.AuthenticationError:
        progress.problem("The API key is not valid. Check it, and start the worker again.")
    except psycopg.OperationalError:
        raise  # Without a database there is nowhere to write it.
    except Exception as error:
        # One search that fails must not stop the worker.
        progress.problem(f"It stopped because of an error. {type(error).__name__}: {error}")
    finally:
        with suppress(psycopg.OperationalError):
            conn.execute(
                """update agent_runs set status = %s, finished_at = now(), activity = '',
                  spent = %s, log = %s where id = %s""",
                (status, round(budget.spent, 6), Jsonb(log), run["id"]),
            )
    return status


def read_profile(conn: Connection, user_id: str) -> tuple[str, Target]:
    profile = conn.execute(
        """select content, goal, country, location, min_salary, exclude
        from cvs join search_targets using (user_id) where user_id = %s and is_active""",
        (user_id,),
    ).fetchone()
    if not profile:
        raise ValueError("the profile is not complete")
    return profile.pop("content"), Target(**profile)


def evaluate_jobs(
    conn: Connection,
    client: anthropic.Anthropic,
    cv: str,
    store: JobStore,
    budget: Budget,
    progress: DatabaseProgress,
) -> None:
    """Evaluate the new jobs, and the ones that an earlier search left without evaluating."""
    jobs = conn.execute(
        """select jobs.id, title, location, salary, url, description,
          coalesce(name, '') as company
        from matches join jobs on jobs.id = job_id
        left join companies on companies.id = company_id
        where user_id = %s and evaluation is null and description <> '' and is_open
          and decision <> 'rejected'
        order by matches.created_at desc, jobs.id""",
        (store.user_id,),
    ).fetchall()
    progress.update(jobs_to_evaluate=len(jobs))
    done = 0
    for number, row in enumerate(jobs):
        name = f"{row['title']}, {row['company'] or 'unknown company'}"
        progress.now(f"Comparing your CV with {name}")
        job = Job(
            title=row["title"],
            location=row["location"],
            salary=row["salary"],
            url=row["url"],
            text=row["description"],
            company=row["company"],
        )
        try:
            outcome = evaluate(client, MODEL, to_markdown(job), cv, date.today(), budget)
        except BudgetExceededError:
            progress.note(
                f"The spending limit was reached. {len(jobs) - number} of {len(jobs)} jobs wait "
                "for the next search"
            )
            return
        if not outcome.evaluation:
            reasons = "; ".join(outcome.rejected[-1])
            progress.problem(f"{name}: could not be evaluated ({reasons})")
            continue
        rating = store.save_evaluation(row["id"], outcome.evaluation.model_dump())
        done += 1
        progress.write("job", f"{rating.score:.0%}, {rating.fit} fit: {name}", row["id"])
        progress.update(jobs_evaluated=done)


def take_run(conn: Connection) -> dict[str, Any] | None:
    """Take the search that has waited the longest."""
    return conn.execute(
        """update agent_runs set status = 'running', started_at = now(), model = %s
        where id = (select id from agent_runs where status = 'waiting' order by id limit 1)
          and status = 'waiting'
        returning id, user_id, spending_limit""",
        (MODEL,),
    ).fetchone()


def close_interrupted(conn: Connection) -> None:
    """Only one worker runs, so a search that is still running lost its worker."""
    conn.execute(
        """with lost as (
          update agent_runs set status = 'failed', finished_at = now(), activity = '',
            error_count = error_count + 1
          where status = 'running' returning id, user_id
        )
        insert into agent_log (run_id, user_id, agent, kind, text)
        select id, user_id, 'search', 'problem', 'The worker was closed before it finished.'
        from lost"""
    )


class Heartbeat:
    """Says that the worker is on, also while it waits for a long answer."""

    def __init__(self) -> None:
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._beat, daemon=True)

    def __enter__(self) -> None:
        self._thread.start()

    def __exit__(self, *error: object) -> None:
        self._stop.set()
        self._thread.join()

    def _beat(self) -> None:
        # The main connection already handles a database that is off.
        with suppress(psycopg.OperationalError), connect() as conn:
            conn.autocommit = True
            while not self._stop.is_set():
                conn.execute(
                    """insert into worker default values
                    on conflict (is_the_only_row) do update set seen_at = now()"""
                )
                self._stop.wait(HEARTBEAT_SECONDS)
            conn.execute("delete from worker")


def serve(client: anthropic.Anthropic) -> None:
    with connect() as conn:
        # Each change is visible at once: the app reads them while the search is running.
        conn.autocommit = True
        if not conn.execute("select pg_try_advisory_lock(%s) as ok", (LOCK,)).fetchone()["ok"]:
            raise SystemExit("Another worker is already running.")
        close_interrupted(conn)
        with Heartbeat():
            print("The worker is on. Start a search from the app. Ctrl+C to close it.")
            while True:
                if run := take_run(conn):
                    print(f"\nSearch {run['id']}, up to ${run['spending_limit']:.2f}")
                    print(f"Search {run['id']}: {run_search(conn, run, client)}")
                time.sleep(WAIT_SECONDS)


def main() -> None:
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        raise SystemExit("ANTHROPIC_API_KEY is missing. See README.md.")
    # The agents already retry. With the SDK's own retries, some calls would not be counted.
    client = anthropic.Anthropic(api_key=api_key, max_retries=0, timeout=300)
    while True:
        try:
            serve(client)
        except psycopg.OperationalError as error:
            print(f"There is no database: {str(error).splitlines()[0]}\nTrying again soon.")
            time.sleep(HEARTBEAT_SECONDS)
        except KeyboardInterrupt:
            print("\nThe worker is closed.")
            return


if __name__ == "__main__":
    main()
