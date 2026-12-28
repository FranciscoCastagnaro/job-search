import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { companyOf, getJobs, getNextSteps } from "@/lib/jobs";
import { requireProfile } from "@/lib/profile";
import { blackButton, lineButton, link } from "@/lib/styles";

import { AddJob } from "./_components/add-job";
import { AddStep } from "./_components/add-step";
import { Calendar } from "./_components/calendar";
import { DaysLeft } from "./_components/days-left";
import { EventTime } from "./_components/event-time";

export const metadata: Metadata = { title: "Today · Job search" };

export default async function TodayPage() {
  await requireProfile();
  const [steps, { toReview, applications }] = await Promise.all([getNextSteps(), getJobs()]);
  const toApply = applications.filter((job) => job.status === "to_send").length;
  const waiting = applications.filter(
    (job) =>
      (job.status === "sent" || job.status === "test") &&
      !steps.some((step) => step.application_id === job.application_id),
  ).length;
  const next = steps.find((step) => !step.is_past);
  const open = applications
    .filter((job) => job.status !== "closed")
    .map((job) => ({
      id: job.application_id!,
      name: `${job.title}, ${companyOf(job)}`,
      status: job.status!,
    }));
  const isEmpty = applications.length === 0 && toReview.length === 0;
  const isDone = steps.length === 0 && toReview.length === 0 && toApply === 0;

  return (
    <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[1fr_21rem]">
      <div>
        <h1 className="max-w-[18ch] text-5xl leading-none sm:text-7xl">
          {next ? (
            <DaysLeft start={next.happens_at!} />
          ) : isEmpty ? (
            "Start with your first job."
          ) : isDone ? (
            "You are up to date."
          ) : (
            "Nothing scheduled. Time to look for work."
          )}
        </h1>
        <p className="mt-4 text-lg">
          {next ? (
            <>
              {next.title}, <EventTime start={next.happens_at!} part="day" />
            </>
          ) : isEmpty ? (
            "Add a job you found or already applied to. The jobs of the search will appear here too."
          ) : (
            "Add a step to an application to see it here."
          )}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {open.length > 0 && <AddStep applications={open} className={blackButton} />}
          <AddJob className={open.length > 0 ? lineButton : blackButton} />
        </div>
      </div>

      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <Calendar
          steps={steps.map((step) => ({
            id: step.step_id!,
            applicationId: step.application_id!,
            title: step.title!,
            start: step.happens_at!,
            hasTime: step.has_time!,
          }))}
        />
      </div>

      <ul className="self-start border-t border-black empty:hidden">
        {steps.map((step) => (
          <Task
            key={step.step_id}
            title={
              <Link href={`/applications?card=${step.application_id}`} className={link}>
                {step.title}
              </Link>
            }
            text={[step.job_title, step.company].filter(Boolean).join(" at ")}
          >
            {step.is_past ? (
              <Link href={`/applications?card=${step.application_id}`} className={blackButton}>
                How did it go?
              </Link>
            ) : (
              <p className="text-lg sm:text-right">
                <DaysLeft start={step.happens_at!} />
                <br />
                <span className="text-base text-quiet">
                  <EventTime start={step.happens_at!} part="day" />
                  <br />
                  <EventTime
                    start={step.happens_at!}
                    end={step.ends_at}
                    hasTime={step.has_time!}
                    part="hours"
                  />
                </span>
              </p>
            )}
          </Task>
        ))}
        {toApply > 0 && (
          <Task
            title={`${toApply} ${toApply === 1 ? "job" : "jobs"} to apply to`}
            text="You liked them, but have not applied yet. They can close at any time."
          >
            <Link href="/applications" className={blackButton}>
              Apply
            </Link>
          </Task>
        )}
        {toReview.length > 0 && (
          <Task
            title={`${toReview.length} new ${toReview.length === 1 ? "job" : "jobs"} to review`}
            text="The search found them for you. Say which ones you like."
          >
            <Link href="/jobs" className={toApply > 0 ? lineButton : blackButton}>
              Review
            </Link>
          </Task>
        )}
        {waiting > 0 && (
          <Task
            title={`Waiting for ${waiting} ${waiting === 1 ? "answer" : "answers"}`}
            text="Nothing to do. If one of them replies, open its card and add the next step."
          >
            <Link href="/applications" className={lineButton}>
              See them
            </Link>
          </Task>
        )}
      </ul>
    </div>
  );
}

type TaskProps = { title: ReactNode; text: string; children: ReactNode };

function Task({ title, text, children }: TaskProps) {
  return (
    <li className="flex flex-col items-start justify-between gap-4 border-b border-black py-6 sm:flex-row sm:items-center sm:gap-10">
      <div>
        <h2 className="text-3xl leading-tight">{title}</h2>
        <p className="mt-1 text-quiet">{text}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </li>
  );
}
