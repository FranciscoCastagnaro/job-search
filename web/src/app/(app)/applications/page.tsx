import type { Metadata } from "next";
import Link from "next/link";

import { companyOf, getJobs, getNextSteps, type Job, type NextStep } from "@/lib/jobs";
import { requireProfile } from "@/lib/profile";
import { blackButton, lineButton } from "@/lib/styles";

import { AddJob } from "../_components/add-job";
import { Board } from "../_components/board";
import type { Card } from "../_components/stages";

export const metadata: Metadata = { title: "Applications · Job search" };

export default async function ApplicationsPage() {
  await requireProfile();
  const [{ applications }, steps] = await Promise.all([getJobs(), getNextSteps()]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl leading-none sm:text-5xl">Applications</h1>
        <AddJob className={blackButton} />
      </div>
      {applications.length > 0 ? (
        <>
          <p className="mt-2">
            Open a card to add its next step or move it.
            <span className="hidden sm:inline"> You can also drag it to another stage.</span>
          </p>
          <Board cards={applications.map((job) => toCard(job, steps))} />
        </>
      ) : (
        <div className="mt-10 bg-lime px-6 py-16 text-center">
          <h2 className="text-4xl">No applications yet.</h2>
          <p className="mt-2 mb-8">Add one you found, or like a new job.</p>
          <Link href="/jobs" className={lineButton}>
            Review new jobs
          </Link>
        </div>
      )}
    </>
  );
}

function toCard(job: Job, steps: NextStep[]): Card {
  const mine = steps.filter((step) => step.application_id === job.application_id);
  const isRepeated = mine.some((step) => step.title === job.next_step);
  return {
    id: job.application_id!,
    title: job.title!,
    company: companyOf(job),
    location: job.location ?? "",
    salary: job.salary ?? "",
    url: job.url!,
    source: job.source ?? "",
    note: isRepeated ? "" : (job.next_step ?? ""),
    status: job.status!,
    closedReason: job.closed_reason,
    appliedOn: job.applied_on,
    steps: mine.map((step) => ({
      id: step.step_id!,
      title: step.title!,
      url: step.url!,
      start: step.happens_at!,
      end: step.ends_at,
      hasTime: step.has_time!,
      isPast: step.is_past!,
    })),
  };
}
