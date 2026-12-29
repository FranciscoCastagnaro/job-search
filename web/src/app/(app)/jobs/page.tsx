import type { Metadata } from "next";
import Link from "next/link";

import { summarize } from "@/lib/evaluation";
import { hostOf } from "@/lib/job-link";
import { companyOf, getJobs, type Job } from "@/lib/jobs";
import { requireProfile } from "@/lib/profile";
import { blackButton } from "@/lib/styles";

import { JobRow } from "../_components/job-row";
import { RestoreForm } from "../_components/restore-form";
import { Stories, type Story } from "../_components/stories";

export const metadata: Metadata = { title: "New jobs" };

const FIT = { high: "High fit", medium: "Medium fit", low: "Low fit" };

export default async function NewJobsPage() {
  await requireProfile();
  const { toReview, discarded } = await getJobs();

  return (
    <>
      <div className="mx-auto max-w-xl text-center">
        <h1 className="text-4xl leading-none sm:text-5xl">New jobs</h1>
        <p className="mt-2 hidden sm:block">
          Found for you, best fit first. Say which ones you like.
        </p>
      </div>
      {toReview.length > 0 ? (
        <Stories stories={toReview.map(toStory)} />
      ) : (
        <div className="mx-auto mt-10 max-w-xl bg-lime px-6 py-16 text-center">
          <h2 className="text-4xl">That was all of them.</h2>
          <p className="mt-2 mb-8">
            The next search will add more. The ones you liked are waiting.
          </p>
          <Link href="/applications" className={blackButton}>
            Go to your applications
          </Link>
        </div>
      )}
      {discarded.length > 0 && (
        <details className="mx-auto mt-20 max-w-5xl">
          <summary className="w-fit cursor-pointer py-3 text-quiet hover:text-black">
            Jobs you discarded ({discarded.length})
          </summary>
          <ul className="border-t border-black">
            {discarded.map((job) => (
              <JobRow key={job.job_id} job={job} note={job.decision_reason}>
                <RestoreForm jobId={job.job_id!} title={job.title!} />
              </JobRow>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function toStory(job: Job): Story {
  return {
    ...summarize(job.evaluation),
    id: job.job_id!,
    title: job.title!,
    company: companyOf(job),
    location: job.location ?? "",
    salary: job.salary || "Salary not published",
    url: job.url!,
    source: job.source || hostOf(job.url!),
    fit: job.fit ? FIT[job.fit] : "Not evaluated yet",
    // Something rules a low fit out, such as the country. "100%" of the rest would only confuse.
    percent: job.score === null || job.fit === "low" ? null : Math.round(job.score * 100),
    ruledOutBy: job.fit === "low" ? (job.reasons?.[0] ?? null) : null,
    concerns: job.fit === "high" ? [] : (job.reasons ?? []),
  };
}
