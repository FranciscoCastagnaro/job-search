import type { Metadata } from "next";
import Link from "next/link";

import { companyOf, getJobs, type Job } from "@/lib/jobs";
import { requireProfile } from "@/lib/profile";
import { getLog, getRuns, isActive, isWorkerOn, type LogLine, type Run } from "@/lib/runs";
import { blackButton, link } from "@/lib/styles";

import { EventTime } from "../_components/event-time";
import { AgentPanel, Feed, FeedLine } from "./agent-panel";
import { AutoRefresh } from "./auto-refresh";
import { Elapsed } from "./elapsed";
import { StartSearch, StopSearch } from "./search-controls";

export const metadata: Metadata = { title: "Search" };

/** The parts of a search, with the names that the worker uses. */
const STAGES = [
  { name: "web", text: "Search the web" },
  { name: "companies", text: "Look at the pages of companies" },
  { name: "sites", text: "Ask the job sites" },
  { name: "choose", text: "Choose which ones to read" },
  { name: "read", text: "Read each job" },
];

const ENDINGS = {
  waiting: "Waiting",
  running: "Working",
  done: "Finished",
  stopped: "You stopped it",
  failed: "It failed",
};

export default async function SearchPage() {
  await requireProfile();
  const [runs, isOn, jobs] = await Promise.all([getRuns(), isWorkerOn(), getJobs()]);
  const latest = runs[0];
  const isWorking = isActive(latest);
  const log = latest ? await getLog(latest.id) : [];
  const jobsById = new Map(
    [...jobs.toReview, ...jobs.applications, ...jobs.discarded].map((job) => [job.job_id, job]),
  );

  return (
    <>
      {/* The page asks again also when nothing runs, to know when the worker is on. */}
      <AutoRefresh milliseconds={isWorking ? 1500 : 5000} />
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-5xl leading-none sm:text-6xl">
            {!isWorking
              ? "Find new jobs"
              : latest.status === "waiting"
                ? "Waiting to start"
                : "Looking for jobs"}
          </h1>
          {isWorking ? (
            <Money run={latest} />
          ) : (
            <p className="mt-3 max-w-xl text-lg">
              Two agents work for you. One searches the web, and the other compares each job with
              your CV. It takes some minutes.
            </p>
          )}
        </div>
        {isWorking ? <StopSearch isStopping={latest.stop_requested} /> : <StartSearch />}
      </header>

      {!isOn && <WorkerIsOff isWaited={isWorking} />}
      {!isWorking && latest?.finished_at && <Result run={latest} toReview={jobs.toReview.length} />}

      {latest && log.length > 0 && (
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <SearchAgent run={latest} log={log.filter((line) => line.agent === "search")} />
          <Evaluator
            run={latest}
            log={log.filter((line) => line.agent === "evaluation")}
            jobs={jobsById}
          />
        </div>
      )}

      {runs.length > 1 && <History runs={runs.slice(1)} />}
    </>
  );
}

function Money({ run }: { run: Run }) {
  return (
    <div className="mt-4 flex items-center gap-4 text-lg tabular-nums">
      {run.status === "running" && (
        <span>
          <Elapsed since={run.started_at} />
        </span>
      )}
      <span>
        ${run.spent.toFixed(2)} of ${run.spending_limit.toFixed(2)}
      </span>
      <span aria-hidden className="h-1.5 w-32 bg-line">
        <span
          className="block h-full bg-black transition-[width] duration-700"
          style={{ width: `${Math.min(100, (run.spent / run.spending_limit) * 100)}%` }}
        />
      </span>
    </div>
  );
}

function WorkerIsOff({ isWaited }: { isWaited: boolean }) {
  return (
    <div role="status" className="mt-8 border border-black p-5">
      <p className="font-medium">
        {isWaited
          ? "The search starts when the worker is on."
          : "The worker is off. You can start a search, and it will wait for it."}
      </p>
      <p className="mt-1 text-quiet">
        Open a terminal in the folder <code>agents</code> of the project and leave this running:
      </p>
      <code className="mt-3 block bg-neutral-100 p-3 text-sm break-all">
        ANTHROPIC_API_KEY=$(security find-generic-password -s job-search-anthropic -w) uv run python
        -m job_agents.worker
      </code>
    </div>
  );
}

function Result({ run, toReview }: { run: Run; toReview: number }) {
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-5 border-y border-black py-5">
      <div>
        <h2 className="text-3xl leading-tight">
          {run.status === "failed"
            ? "The last search failed"
            : `${count(run.jobs_found, "new job", "new jobs")} in the last search`}
        </h2>
        <p className="mt-1 text-quiet">
          <EventTime start={run.started_at} part="short" />. {ENDINGS[run.status]},{" "}
          {count(run.jobs_evaluated, "job", "jobs")} compared with your CV, ${run.spent.toFixed(2)}{" "}
          spent
          {run.error_count > 0 && `, ${count(run.error_count, "problem", "problems")}`}.
        </p>
      </div>
      {toReview > 0 && (
        <Link href="/jobs" className={blackButton}>
          Review {count(toReview, "job", "jobs")}
        </Link>
      )}
    </div>
  );
}

function SearchAgent({ run, log }: { run: Run; log: LogLine[] }) {
  const current = log.findLast((line) => line.kind === "stage")?.text;
  const position = STAGES.findIndex((stage) => stage.name === current);
  const isFinished = run.status === "done" || run.jobs_to_evaluate > 0 || !isActive(run);

  return (
    <AgentPanel
      name="Search agent"
      color="bg-sky"
      state={isFinished ? "finished" : "working"}
      text={
        isFinished
          ? `Found ${count(run.jobs_found, "new job", "new jobs")}`
          : run.activity || "Reading your CV"
      }
    >
      <ol className="mb-5 grid gap-1.5">
        {STAGES.map((stage, index) => {
          const isDone = index < position || (isFinished && index === position);
          const isNow = index === position && !isFinished;
          return (
            <li
              key={stage.name}
              aria-current={isNow ? "step" : undefined}
              className={`flex gap-3 ${isNow ? "font-medium" : isDone ? "" : "text-black/60"}`}
            >
              <span aria-hidden className="w-4 text-center">
                {isDone ? "✓" : isNow ? "●" : "○"}
              </span>
              {stage.text}
              {isDone && <span className="sr-only">, done</span>}
            </li>
          );
        })}
      </ol>
      <Feed label="What the search agent did">
        {log
          .filter((line) => line.kind !== "stage")
          .reverse()
          .map((line) => (
            <FeedLine key={line.id}>
              {line.kind === "query" ? (
                <>Searched “{line.text}”</>
              ) : line.kind === "job" ? (
                <strong className="font-medium">+ {line.text}</strong>
              ) : line.kind === "problem" ? (
                <span className="text-black/70">Problem: {line.text}</span>
              ) : (
                line.text
              )}
            </FeedLine>
          ))}
      </Feed>
    </AgentPanel>
  );
}

type EvaluatorProps = { run: Run; log: LogLine[]; jobs: Map<number | null, Job> };

function Evaluator({ run, log, jobs }: EvaluatorProps) {
  const total = run.jobs_to_evaluate;
  const isWaiting = isActive(run) && log.length === 0 && total === 0;
  const state = isWaiting ? "waiting" : isActive(run) ? "working" : "finished";
  const seen = log.filter((line) => line.kind === "job" || line.kind === "problem").length;

  return (
    <AgentPanel
      name="Evaluator"
      color="bg-lilac"
      state={state}
      text={
        state === "waiting"
          ? "Waits for the jobs of the search agent"
          : state === "working"
            ? run.activity
            : `Compared ${count(run.jobs_evaluated, "job", "jobs")} with your CV`
      }
    >
      {total > 0 && (
        <div className="mb-5">
          <div className="flex justify-between tabular-nums">
            <span>Compared with your CV</span>
            <span>
              {seen} of {total}
            </span>
          </div>
          <div aria-hidden className="mt-2 h-1.5 bg-black/15">
            <div
              className="h-full bg-black transition-[width] duration-700"
              style={{ width: `${(seen / total) * 100}%` }}
            />
          </div>
        </div>
      )}
      {log.length > 0 && (
        <Feed label="What the evaluator did">
          {log.toReversed().map((line) => {
            const job = jobs.get(line.job_id);
            return (
              <FeedLine key={line.id}>
                {line.kind === "job" && job?.score != null ? (
                  <span className="flex items-baseline gap-4">
                    <span className="w-14 shrink-0 font-serif text-2xl">
                      {job.fit === "low" ? "Low" : `${Math.round(job.score * 100)}%`}
                    </span>
                    <span>
                      <a href={job.url!} target="_blank" rel="noreferrer" className={link}>
                        {job.title}
                      </a>
                      <span className="block text-sm">
                        {companyOf(job)}, {job.fit === "low" ? job.reasons?.[0] : `${job.fit} fit`}
                      </span>
                    </span>
                  </span>
                ) : (
                  line.text
                )}
              </FeedLine>
            );
          })}
        </Feed>
      )}
    </AgentPanel>
  );
}

function History({ runs }: { runs: Run[] }) {
  return (
    <details className="mt-10">
      <summary className="w-fit cursor-pointer py-3 text-quiet hover:text-black">
        Earlier searches
      </summary>
      <ul className="border-t border-black">
        {runs.map((run) => (
          <li
            key={run.id}
            className="flex flex-wrap justify-between gap-x-6 border-b border-line py-3 tabular-nums"
          >
            <EventTime start={run.started_at} part="short" />
            <span className="text-quiet">
              {ENDINGS[run.status]}, ${run.spent.toFixed(2)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function count(number: number, one: string, many: string): string {
  return `${number} ${number === 1 ? one : many}`;
}
