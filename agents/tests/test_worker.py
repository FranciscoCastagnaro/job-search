"""The worker against a real database. Skipped if DATABASE_URL is not set."""

import json
import os
import uuid
from collections.abc import Iterator
from types import SimpleNamespace as Block

import anthropic
import pytest
from test_search import FakeClient, Site, keywords_answer, page, triage_answer, usage, web_answer

from job_agents.db import Connection, connect
from job_agents.worker import close_interrupted, run_search, take_run

SITE = {"https://x.com/1": page(), "https://x.com/2": page(title="AI Engineer")}


@pytest.fixture
def conn() -> Iterator[Connection]:
    if "DATABASE_URL" not in os.environ:
        pytest.skip("DATABASE_URL is not set")
    with connect() as connection:
        # The boards and searches of other people would change the results.
        connection.execute("delete from job_boards; delete from agent_runs")
        yield connection
        connection.rollback()  # Nothing from the tests stays in the database.


@pytest.fixture
def user_id(conn: Connection) -> str:
    new_id = str(uuid.uuid4())
    conn.execute(
        "insert into auth.users (id, email) values (%s, %s)", (new_id, f"{new_id}@example.com")
    )
    conn.execute(
        """insert into cvs (user_id, name, content, is_active)
        values (%s, 'cv', 'Django APIs', true)""",
        (new_id,),
    )
    conn.execute(
        "insert into search_targets (user_id, goal, country) values (%s, 'Backend', 'AR')",
        (new_id,),
    )
    return new_id


def evaluation_answer(match: str = "full") -> Block:
    requirement = {
        "name": "Django",
        "kind": "main_technology",
        "importance": "required",
        "posting_quote": "Python and Django",
        "match": match,
        "cv_quote": "Django" if match == "full" else None,
        "years_required": None,
        "years_shown": None,
    }
    text = json.dumps({"requirements": [requirement], "blockers": []})
    return Block(content=[Block(type="text", text=text)], stop_reason="end_turn", usage=usage())


def web_answers(*links: str) -> list[Block]:
    return [web_answer(list(links), list(links)), *[web_answer([], [])] * 3]


def start(conn: Connection, user_id: str, limit: float = 5) -> dict:
    conn.execute(
        """insert into agent_runs (user_id, kind, model, spending_limit, status)
        values (%s, 'search', '', %s, 'waiting')""",
        (user_id, limit),
    )
    run = take_run(conn)
    assert run
    return run


def read_run(conn: Connection, run: dict) -> dict:
    return conn.execute("select * from agent_runs where id = %s", (run["id"],)).fetchone()


def read_log(conn: Connection, run: dict, kind: str) -> list[str]:
    rows = conn.execute(
        "select text from agent_log where run_id = %s and kind = %s order by id", (run["id"], kind)
    )
    return [row["text"] for row in rows]


def full_client(*evaluations: object) -> FakeClient:
    return FakeClient(
        *web_answers("https://x.com/1", "https://x.com/2"),
        keywords_answer(),
        triage_answer((1, "strong"), (2, "maybe")),
        *evaluations,
    )


def test_finds_evaluates_and_tells_what_it_does(conn: Connection, user_id: str) -> None:
    run = start(conn, user_id)
    client = full_client(evaluation_answer(), evaluation_answer("none"))
    assert run_search(conn, run, client, Site(SITE)) == "done"

    jobs = conn.execute(
        """select title, fit::text, decision::text from matches join jobs on jobs.id = job_id
        where user_id = %s order by jobs.id""",
        (user_id,),
    ).fetchall()
    assert [tuple(job.values()) for job in jobs] == [
        ("Backend Engineer", "high", "pending"),
        ("AI Engineer", "low", "pending"),
    ]
    saved = read_run(conn, run)
    assert (saved["jobs_found"], saved["jobs_to_evaluate"], saved["jobs_evaluated"]) == (2, 2, 2)
    # 4 searches at $0.022, two calls to Haiku at $0.0006 and two evaluations at $0.012.
    assert float(saved["spent"]) == pytest.approx(0.1132)
    assert saved["finished_at"] and saved["activity"] == ""
    assert read_log(conn, run, "stage") == ["web", "companies", "sites", "choose", "read"]
    assert read_log(conn, run, "query") == ["django remote"] * 4
    assert read_log(conn, run, "job")[2:] == [
        "100%, high fit: Backend Engineer, Acme",
        "0%, low fit: AI Engineer, Acme",
    ]


def test_searching_twice_adds_nothing(conn: Connection, user_id: str) -> None:
    run_search(
        conn,
        start(conn, user_id),
        full_client(evaluation_answer(), evaluation_answer()),
        Site(SITE),
    )
    run = start(conn, user_id)
    client = FakeClient(*web_answers("https://x.com/1"), keywords_answer(), triage_answer())
    assert run_search(conn, run, client, Site(SITE)) == "done"
    assert read_run(conn, run)["jobs_found"] == 0


def test_the_same_opening_with_another_link_is_not_added(conn: Connection, user_id: str) -> None:
    recruiter = page(title="Acme - Backend Engineer", description="Our client, a startup. " * 20)
    site = Site({"https://x.com/1": page(), "https://recruiter.com/9": recruiter})
    client = FakeClient(
        *web_answers("https://x.com/1", "https://recruiter.com/9"),
        keywords_answer(),
        triage_answer((1, "strong"), (2, "strong")),
        evaluation_answer(),
    )
    run = start(conn, user_id)
    assert run_search(conn, run, client, site) == "done"
    assert read_run(conn, run)["jobs_found"] == 1


def test_stops_when_the_person_asks_and_keeps_the_jobs(conn: Connection, user_id: str) -> None:
    run = start(conn, user_id)

    def fetch(url: str) -> bytes:
        if url == "https://x.com/2":
            conn.execute("update agent_runs set stop_requested = true where id = %s", (run["id"],))
        return Site(SITE)(url)

    client = full_client()  # No answers for the evaluator: asking for one would fail.
    assert run_search(conn, run, client, fetch) == "stopped"
    assert read_run(conn, run)["status"] == "stopped"
    assert len(read_log(conn, run, "job")) == 2


def test_never_goes_over_the_limit(conn: Connection, user_id: str) -> None:
    run = start(conn, user_id, limit=1)
    client = full_client(evaluation_answer(), evaluation_answer())
    assert run_search(conn, run, client, Site(SITE)) == "done"
    assert float(read_run(conn, run)["spent"]) < 1

    # What costs too much waits for another search, and is not lost.
    job = conn.execute(
        """insert into jobs (title, url, url_key, fingerprint, description)
        values ('Long', 'https://x.com/long', 'test-long', 'long', %s) returning id""",
        ("x" * 600_000,),
    ).fetchone()
    conn.execute("insert into matches (user_id, job_id) values (%s, %s)", (user_id, job["id"]))
    run = start(conn, user_id, limit=1)
    client = FakeClient(*web_answers(), keywords_answer(), triage_answer())
    assert run_search(conn, run, client, Site({})) == "done"
    assert "1 of 1 jobs wait for the next search" in read_log(conn, run, "note")[-1]


def test_a_job_the_database_rejects_does_not_stop_the_others(
    conn: Connection, user_id: str
) -> None:
    broken = {
        "title": "Bad link",
        "companyName": "Beta",
        "description": "APIs",
        "applicationLink": "http://beta.com/1",
        "expiryDate": None,
    }
    api = "https://himalayas.app/jobs/api/search?q=django&country=AR&sort=recent"
    client = FakeClient(
        *web_answers("https://x.com/1"),
        keywords_answer("django"),
        triage_answer((2, "strong"), (1, "strong")),
        evaluation_answer(),
    )
    run = start(conn, user_id)
    site = Site(
        {
            "https://x.com/1": page(title="Back\0end \ud800Engineer"),
            api: {"jobs": [broken]},
        }
    )
    assert run_search(conn, run, client, site) == "done"
    assert read_run(conn, run)["jobs_found"] == 1
    assert any("the database rejected it" in text for text in read_log(conn, run, "problem"))


def test_a_wrong_key_fails_and_says_it(conn: Connection, user_id: str) -> None:
    response = Block(status_code=401, request=None, headers={})
    error = anthropic.AuthenticationError("invalid x-api-key", response=response, body=None)

    class BrokenClient(FakeClient):
        def create(self, **request: object) -> object:
            raise error

    run = start(conn, user_id)
    assert run_search(conn, run, BrokenClient(), Site({})) == "failed"
    assert read_log(conn, run, "problem") == [
        "The API key is not valid. Check it, and start the worker again."
    ]
    assert read_run(conn, run)["spent"] == 0


def test_learns_from_the_decisions(conn: Connection, user_id: str) -> None:
    run_search(
        conn,
        start(conn, user_id),
        full_client(evaluation_answer(), evaluation_answer()),
        Site(SITE),
    )
    conn.execute(
        """update matches set decision = 'rejected', decision_reason = 'Too much PHP'
        where user_id = %s and fit = 'high' and job_id = (
          select min(job_id) from matches where user_id = %s)""",
        (user_id, user_id),
    )
    client = FakeClient(*web_answers(), keywords_answer(), triage_answer())
    run_search(conn, start(conn, user_id), client, Site({}))
    assert "Rejected Backend Engineer (Acme): Too much PHP" in str(client.requests[0]["messages"])


def test_a_search_without_its_worker_is_closed(conn: Connection, user_id: str) -> None:
    run = start(conn, user_id)
    assert take_run(conn) is None  # Nobody else can take it.
    close_interrupted(conn)
    assert read_run(conn, run)["status"] == "failed"
    assert read_log(conn, run, "problem") == ["The worker was closed before it finished."]
