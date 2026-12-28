import type { ReactNode } from "react";

import { summarize } from "@/lib/evaluation";
import { getHome, type Job, type Status } from "@/lib/jobs";

import { DecideForm, RestoreForm } from "./_components/decide-form";
import { EventTime } from "./_components/event-time";
import { FitBadge, JobHeading } from "./_components/job-heading";
import { StatusForm } from "./_components/status-form";

const IN_PROGRESS: [Status, string][] = [
  ["offer", "Offer"],
  ["interview", "Interview"],
  ["test", "Technical test"],
  ["to_send", "To apply"],
  ["sent", "Applied"],
];

export default async function HomePage() {
  const { events, toDecide, applications, discarded } = await getHome();
  const closed = applications.filter((job) => job.status === "closed");

  return (
    <div className="space-y-12">
      <section>
        <h1 className="text-xl font-semibold">Needs your attention</h1>
        {events.length === 0 ? (
          <Empty>No interviews, tests or deadlines coming up.</Empty>
        ) : (
          <ul className="mt-3 space-y-3">
            {events.map((event) => (
              <li
                key={event.event_id}
                className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3"
              >
                <p className="font-medium">
                  <EventTime start={event.happens_at ?? ""} end={event.ends_at} />
                </p>
                <p className="mt-1 text-sm">{event.title}</p>
                <p className="text-sm text-stone-600">
                  {[event.job_title, event.company].filter(Boolean).join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-xl font-semibold">Your applications</h2>
        {applications.length === 0 && <Empty>Jobs you like will appear here.</Empty>}
        {IN_PROGRESS.map(([status, label]) => {
          const jobs = applications.filter((job) => job.status === status);
          return (
            jobs.length > 0 && (
              <div key={status} className="mt-5">
                <h3 className="text-sm font-semibold text-stone-600">
                  {label} ({jobs.length})
                </h3>
                <ApplicationList jobs={jobs} />
              </div>
            )
          );
        })}
        {closed.length > 0 && (
          <Folded label={`Closed (${closed.length})`}>
            <ApplicationList jobs={closed} />
          </Folded>
        )}
      </section>

      <section>
        <h2 className="text-xl font-semibold">Jobs to decide ({toDecide.length})</h2>
        {toDecide.length === 0 && <Empty>You are up to date. The next search will add more.</Empty>}
        <ul className="mt-3 space-y-4">
          {toDecide.map((job) => (
            <JobToDecide key={job.job_id} job={job} />
          ))}
        </ul>
        {discarded.length > 0 && (
          <Folded label={`Discarded (${discarded.length})`}>
            <ul className="divide-y divide-stone-200">
              {discarded.map((job) => (
                <li key={job.job_id} className="flex items-start justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <JobHeading job={job} />
                    {job.decision_reason && (
                      <p className="mt-1 text-sm">You said: {job.decision_reason}</p>
                    )}
                  </div>
                  <RestoreForm jobId={job.job_id!} title={job.title!} />
                </li>
              ))}
            </ul>
          </Folded>
        )}
      </section>
    </div>
  );
}

function ApplicationList({ jobs }: { jobs: Job[] }) {
  return (
    <ul className="divide-y divide-stone-200">
      {jobs.map((job) => {
        const status = job.closed_reason ? `closed:${job.closed_reason}` : job.status!;
        return (
          <li
            key={job.job_id}
            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
          >
            <div className="min-w-0">
              <JobHeading job={job} />
              {job.next_step && <p className="mt-1 text-sm">{job.next_step}</p>}
            </div>
            {/* The key starts the form again with the new status after saving. */}
            <StatusForm
              key={status}
              applicationId={job.application_id!}
              current={status}
              title={job.title!}
            />
          </li>
        );
      })}
    </ul>
  );
}

function JobToDecide({ job }: { job: Job }) {
  const { strengths, gaps } = summarize(job.evaluation);
  const reasons = job.fit === "high" ? [] : (job.reasons ?? []);

  return (
    <li className="rounded-lg border border-stone-200 bg-white p-4 sm:p-5">
      <div className="flex flex-col-reverse items-start gap-2 sm:flex-row sm:justify-between sm:gap-6">
        <JobHeading job={job} />
        <FitBadge job={job} />
      </div>
      <dl className="mt-3 space-y-1 text-sm">
        <Row label="You have" items={strengths} />
        <Row label="Missing" items={gaps} />
        <Row label="Why not high" items={reasons} />
      </dl>
      <DecideForm jobId={job.job_id!} title={job.title!} />
    </li>
  );
}

function Row({ label, items }: { label: string; items: string[] }) {
  return (
    items.length > 0 && (
      <div>
        <dt className="inline font-medium">{label}: </dt>
        <dd className="inline text-stone-700">{items.join("; ")}</dd>
      </div>
    )
  );
}

function Folded({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="mt-6">
      <summary className="w-fit cursor-pointer rounded-md py-1 text-sm font-semibold text-stone-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
        {label}
      </summary>
      {children}
    </details>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-stone-600">{children}</p>;
}
