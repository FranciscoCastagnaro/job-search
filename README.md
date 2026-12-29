# Finding a Job is a Job

[![CI](https://github.com/FranciscoCastagnaro/job-search/actions/workflows/ci.yml/badge.svg)](https://github.com/FranciscoCastagnaro/job-search/actions/workflows/ci.yml)

**Two AI agents look for jobs that fit your CV. You decide which ones are worth it, and follow each application until the offer.**

![The Today page: the next interview, a calendar and what to do now](docs/images/today.png)

The name is only half a joke. It is the same searches every day, hundreds of postings that do not fit, and a spreadsheet to remember who never answered. I built this to do the boring part for me, and I use it for my own search.

## Watch the agents work

![The search agent and the evaluator working live](docs/images/agents.gif)

Everything is live: each search, each job and each cent. You choose the most it can spend, and you can stop it at any moment.

*This recording uses invented jobs and is faster than real life. A real search takes some minutes and cost me about 2 USD for 30 jobs.*

## The two agents

### Search agent

It looks for jobs that you could get **and** would want. It reads your CV, the work you want, where you can work, your minimum salary and what you do not want.

**Where it looks**

- **The web, from four angles:** every title this work can have, the technologies and tasks without titles, local sites in the language of your country, and pages of companies that are hiring.
- **Company pages:** when it finds a company that publishes its jobs on Ashby, Greenhouse or Lever, it remembers it and checks its openings in every search.
- **Job sites:** Get on Board and Himalayas, through their public APIs.

**What it keeps**

1. It leaves out the titles and locations that clearly do not fit: another profession, a very different level, or a place that excludes you. If there is a doubt, the job stays.
2. It reads each job in full. If the page is closed, expired or cannot be read, the job does not enter.
3. It removes repeated jobs, even when a recruiter publishes the same one with another link.

It also learns: your last 40 decisions, with your reasons, are part of the next search.

### Evaluator

It answers one question: **is this job worth a look?** Claude finds what the job asks for and matches it with your CV. Then normal Python code calculates the rating, so the same answer always gives the same result.

| Rating | When |
|---|---|
| **High** | You have the main technologies and at least 60% of the important requirements |
| **Medium** | You have a main technology, or a similar one, but something important is missing |
| **Low** | You have no main technology or similar one, or something rules you out, such as the location or the language |

**What it considers**

- **Similar counts as half.** Knowing Django when they ask for FastAPI is half a match, not zero.
- **Years are flexible.** One year less than they ask changes nothing. More than that lowers a high to medium, never to low.
- **"Nice to have" never lowers the rating.**
- **No quote, no claim.** Each requirement must quote the job, and each match must quote your CV. The program checks that the words are really there, and rejects the answer if they are not.
- **When in doubt, it rounds up.** Missing a good job is worse than looking at an average one.

Low jobs never reach your list. The page of the agents still says which ones were left out and why. The rest are ordered by the rating, and you decide. The complete rules are in [docs/rating-rules.md](docs/rating-rules.md).

## Follow your applications

| New jobs, one at a time | Every application, by stage |
|---|---|
| ![A new job with its score and two buttons](docs/images/jobs.png) | ![A board with five stages](docs/images/applications.png) |

Drag a card to **Interview** and the app asks when it is. After 14 days of silence, it tells you that they probably will not answer.

## Careful with your money and your data

- **A real spending limit.** Before each call to Claude, the agents estimate the most it could cost, on the high side. If that goes over your limit, they do not make it.
- **Each person sees only their data.** Postgres itself enforces it, with tests where one user attacks another.
- **The API key never reaches the web app or the browser.** Only the worker, a separate Python program, has it.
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

**4. Start the worker**, the program that runs the agents when you press **New search**. It needs a key of the [Claude API](https://platform.claude.com), and each search costs money.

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
