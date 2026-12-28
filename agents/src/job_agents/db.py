"""Connection to the database, for the agents.

They connect straight to Postgres, so everything in a run is saved together or not at all. This
connection skips Row Level Security: every query here must filter by user_id itself.
"""

import os

import psycopg
from psycopg.rows import dict_row

# The database of "supabase start". It only exists on this computer.
LOCAL_DATABASE = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"

Connection = psycopg.Connection[dict]


def connect() -> Connection:
    return psycopg.connect(os.environ.get("DATABASE_URL", LOCAL_DATABASE), row_factory=dict_row)


def find_user(conn: Connection, email: str | None) -> str:
    """Return the id of the person with that email, or of the only person there is."""
    users = conn.execute(
        "select id, email from auth.users where %(email)s::text is null or email = %(email)s",
        {"email": email},
    ).fetchall()
    if len(users) == 1:
        return str(users[0]["id"])
    if not users:
        raise SystemExit("There is no such user. Create it in Studio: Authentication > Users.")
    raise SystemExit("There are several users. Choose one with --email.")
