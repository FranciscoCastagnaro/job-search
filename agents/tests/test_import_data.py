"""The import against a real database. Skipped if DATABASE_URL is not set."""

import json
import os
import uuid
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest

from job_agents.db import Connection, connect
from job_agents.import_data import Importer, body

ASHBY = "https://jobs.ashbyhq.com/recruiter"
TRACKER = [
    ("AI Engineer", "Acme", "Recruiter", "https://recruiter.dev/ai", "Enviado"),
    ("Backend", "Beta", None, f"{ASHBY}/b1", "Cerrado"),
    ("Frontend", "Gamma", None, "https://gamma.com/1", "No me gusto"),
]
EXPECTED = [
    ("AI Engineer", "liked", "sent"),
    ("Backend", "liked", "closed"),
    ("Frontend", "rejected", None),
]


@pytest.fixture
def conn() -> Iterator[Connection]:
    if "DATABASE_URL" not in os.environ:
        pytest.skip("DATABASE_URL is not set")
    with connect() as connection:
        yield connection
        connection.rollback()  # Nothing from the tests stays in the database.


@pytest.fixture
def user_id(conn: Connection) -> str:
    new_id = str(uuid.uuid4())
    email = f"{new_id}@example.com"
    conn.execute("insert into auth.users (id, email) values (%s, %s)", (new_id, email))
    return new_id


@pytest.fixture
def private_dir(tmp_path: Path) -> Path:
    (tmp_path / "cv.md").write_text("Django")
    (tmp_path / "target.json").write_text('{"goal": "Backend", "country": "AR", "location": ""}')
    (tmp_path / "found").mkdir()
    # The recruiter writes the company in the title, and the tracker has another link to it.
    found = {
        "id": "001",
        "file": "001-ai.md",
        "title": "Acme - AI Engineer",
        "company": "Recruiter",
        "location": "Remote",
        "salary": "",
        "url": f"{ASHBY}/a1",
        "key": f"{ASHBY}/a1?test",
        "fingerprint": "test acme ai engineer",
        "confirmed_open": "2026-12-28T00:00:00",
    }
    (tmp_path / "found" / "found.json").write_text(json.dumps([found]))
    (tmp_path / "found" / "001-ai.md").write_text("# Acme\n\n- Link: x\n\nThe text\n")
    names = ("title", "company", "via", "url", "status")
    rest = {
        "fit": "Alto",
        "salary": "",
        "location": "",
        "why": "",
        "missing": "",
        "posted_on": None,
    }
    save_tracker(tmp_path, [dict(zip(names, row, strict=True)) | rest for row in TRACKER])
    return tmp_path


def save_tracker(private_dir: Path, rows: list[dict]) -> None:
    (private_dir / "tracker.json").write_text(json.dumps(rows))


def read_tracker(private_dir: Path) -> list[dict]:
    return json.loads((private_dir / "tracker.json").read_text())


def read_jobs(conn: Connection, user_id: str) -> list[tuple]:
    rows = conn.execute(
        """select title, decision::text, status::text from matches join jobs on id = job_id
        left join applications using (user_id, job_id) where user_id = %s order by title""",
        (user_id,),
    )
    return [tuple(row.values()) for row in rows]


def test_importing_twice_changes_nothing(conn: Connection, user_id: str, private_dir: Path) -> None:
    Importer(conn, user_id, private_dir).run()
    assert read_jobs(conn, user_id) == EXPECTED
    Importer(conn, user_id, private_dir).run()
    assert read_jobs(conn, user_id) == EXPECTED


def test_changes_made_in_the_app_are_kept(
    conn: Connection, user_id: str, private_dir: Path
) -> None:
    Importer(conn, user_id, private_dir).run()
    conn.execute(
        "update applications set status = 'interview' where status = 'sent' and user_id = %s",
        (user_id,),
    )
    conn.execute(
        "update matches set decision = 'rejected' where decision = 'liked' and user_id = %s",
        (user_id,),
    )
    before = read_jobs(conn, user_id)
    Importer(conn, user_id, private_dir).run()
    assert read_jobs(conn, user_id) == before


def test_wrong_totals_stop_the_import(conn: Connection, user_id: str, private_dir: Path) -> None:
    rows = read_tracker(private_dir)
    save_tracker(private_dir, [*rows, rows[0]])
    with pytest.raises(SystemExit, match="Nothing was saved"):
        Importer(conn, user_id, private_dir).run()


def test_a_link_that_is_not_https_is_rejected(
    conn: Connection, user_id: str, private_dir: Path
) -> None:
    rows = read_tracker(private_dir)
    rows[2]["url"] = "javascript:alert(1)"
    save_tracker(private_dir, rows)
    with pytest.raises(psycopg.errors.CheckViolation):
        Importer(conn, user_id, private_dir).run()


def test_the_body_leaves_out_the_data_at_the_top(tmp_path: Path) -> None:
    path = tmp_path / "job.md"
    path.write_text("# Title\n\n- Company: Acme\n- Link: x\n\nAbout us\n- Django\n")
    assert body(path) == "About us\n- Django"
