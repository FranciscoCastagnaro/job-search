# Job search

[![CI](https://github.com/FranciscoCastagnaro/job-search/actions/workflows/ci.yml/badge.svg)](https://github.com/FranciscoCastagnaro/job-search/actions/workflows/ci.yml)

**Two AI agents look for jobs that fit your CV. You decide which ones are worth it, and follow each application until the offer.**

![The Today page: the next interview, a calendar and what to do now](docs/images/today.png)

Looking for a job is a job: the same searches every day, hundreds of postings that do not fit, and a spreadsheet to remember who never answered. I built this to do the boring part for me, and I use it for my own search.

## Watch the agents work

![The search agent and the evaluator working live](docs/images/agents.gif)

1. **The search agent** reads your CV and the work you want. It searches the web, the pages of companies that are hiring and job sites. It keeps only jobs that it could read and that do not say they are closed.
2. **The evaluator** compares each job with your CV: what they ask for, what you have, and what is missing.
3. **You decide.** Say "I like it" or "Not for me", and why. The next search learns from your reasons.

Everything is live: each search, each job and each cent. You choose the most it can spend, and you can stop it at any moment.

*This recording uses invented jobs and is faster than real life. A real search takes some minutes and cost me about 2 USD for 30 jobs.*

## Follow your applications

| New jobs, one at a time | Every application, by stage |
|---|---|
| ![A new job with its score and two buttons](docs/images/jobs.png) | ![A board with five stages](docs/images/applications.png) |

Drag a card to **Interview** and the app asks when it is. After 14 days of silence, it tells you that they probably will not answer.

## How it works

```mermaid
flowchart LR
    you([You]) --> web["Web app<br/>Next.js"]
    web -- "1. asks for a search" --> db[("Postgres<br/>Supabase")]
    worker["Worker<br/>Python"] -- "2. takes it" --> db
    worker --> search["Search agent"]
    worker --> evaluator["Evaluator"]
    search --> sources["The web, company pages<br/>and job sites"]
    search --> claude["Claude API"]
    evaluator --> claude
    worker -- "3. writes each step" --> db
    db -- "4. shows it live" --> web
```

The web app never runs the agents. It leaves a request in the database, and a worker does it. A search takes minutes, so it must not depend on an open browser tab or on a server that stops slow requests.

### Decisions I care about

- **Claude reads, code decides.** Claude finds the requirements and matches them with the CV. The rating is calculated by normal Python code, with [written rules](docs/rating-rules.md), so the same answer always gives the same rating.
- **No quote, no claim.** Every strength must quote the CV and every requirement must quote the posting. The program looks for the exact words, and rejects the answer if they are not there.
- **The limit is checked before spending.** Before each call, the agents calculate the worst possible cost. If it could go over the limit, they stop.
- **Each person sees only their data.** Row Level Security in Postgres, with tests where one user attacks another.
- **The API key stays with the worker.** It never reaches the web app or the browser.
- **It respects the sites.** No LinkedIn scraping, no automatic applications, and it obeys `robots.txt`.

## Run it on your computer

You need [Docker](https://docs.docker.com/get-started/get-docker/), the [Supabase CLI](https://supabase.com/docs/guides/local-development), [Node.js](https://nodejs.org) 20.9 or newer and [uv](https://docs.astral.sh/uv/).

**1. Start the database**

```bash
git clone https://github.com/FranciscoCastagnaro/job-search.git
cd job-search
supabase start
```

**2. Start the web app**

```bash
cd web
npm install
cp .env.example .env.local    # paste the publishable key that "supabase status" shows
npm run dev
```

**3. Create your user.** There is no public sign-up. Open [Studio](http://127.0.0.1:54323), go to **Authentication > Users > Add user**, and log in at [localhost:3000](http://localhost:3000).

**4. Start the worker**, to run searches. It needs a key of the [Claude API](https://platform.claude.com), and each search costs money.

```bash
cd agents
ANTHROPIC_API_KEY=your-key uv run python -m job_agents.worker
```

### Just looking?

You can see the app full of invented data, without an API key. Do steps 1 to 3 with the user `demo@example.com`, and then, from the root of the project:

```bash
docker exec -i supabase_db_job-search psql -U postgres < supabase/sample_data.sql
```

## Tests

```bash
# Permissions and database functions
supabase test db

# The agents, with an invented API and internet
(cd agents && uv run ruff check . && uv run pytest)

# The web app
(cd web && npm run lint && npm run typecheck)
```

No test calls the real API, so running them is free.

## Project structure

```
agents/     The search agent, the evaluator and the worker (Python)
web/        The app (Next.js, TypeScript, Tailwind)
supabase/   Tables, permissions, functions and their tests (Postgres)
docs/       The rating rules
```

## What is missing

It is a first version, made for one person and running on one computer.

- [ ] Measure the evaluator with more jobs rated by hand
- [ ] Put the browser tests in this repository and in CI
- [ ] Read emails to suggest the next step of each application
- [ ] Publish it on the internet

## Thanks

Some jobs come from the public APIs of [Get on Board](https://www.getonbrd.com) and [Himalayas](https://himalayas.app). The app names them and links to their pages.

Built by [Francisco Castagnaro](https://github.com/FranciscoCastagnaro), in Buenos Aires.
