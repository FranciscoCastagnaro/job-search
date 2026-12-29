# Agents

Two agents that work for the web app:

- **Search**: looks for open jobs on the web, on company pages and on job sites.
- **Evaluator**: compares each job with the CV and gives it a rating. The rules are in
  [`docs/rating-rules.md`](../docs/rating-rules.md).

## The worker

The web app does not run the agents. It leaves a request in the database, and the worker does it.

```bash
cd agents
ANTHROPIC_API_KEY=... uv run python -m job_agents.worker
```

Leave it open and press **New search** in the app. Close it with Ctrl+C.

On macOS, the key can stay in the Keychain instead of a file:

```bash
security add-generic-password -a "$USER" -s job-search-anthropic -w    # asks for the key, once
ANTHROPIC_API_KEY=$(security find-generic-password -s job-search-anthropic -w) uv run python -m job_agents.worker
```

Without `DATABASE_URL`, it uses the database of `supabase start`.

## Tests

```bash
uv run ruff check . && uv run ruff format --check .
uv run pytest
```

The tests of the worker and the import need a database. They change nothing in it, but close the
worker first:

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres uv run pytest
```
