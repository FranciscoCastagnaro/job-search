import type { Metadata } from "next";
import Link from "next/link";

import { hostOf } from "@/lib/job-link";
import { companyOf, getJobs, getNextSteps } from "@/lib/jobs";
import { requireProfile } from "@/lib/profile";
import { blackButton, lineButton, link } from "@/lib/styles";

import { AddJob } from "./_components/add-job";
import { AddStep } from "./_components/add-step";
import { Calendar } from "./_components/calendar";
import { DaysLeft } from "./_components/days-left";
import { EventTime } from "./_components/event-time";
import { PhraseOfTheDay } from "./_components/phrase-of-the-day";
import { isMoving } from "./_components/stages";
import { Task } from "./_components/task";
import { WaitingTasks } from "./_components/waiting-tasks";

export const metadata: Metadata = { title: "Today" };

export default async function TodayPage() {
  await requireProfile();
  const [allSteps, { toReview, applications }] = await Promise.all([getNextSteps(), getJobs()]);
  const moving = applications.filter((job) => isMoving(job.status));
  const steps = allSteps.filter((step) =>
    moving.some((job) => job.application_id === step.application_id),
  );
  const toApply = applications.filter((job) => job.status === "to_send").length;
  const waiting = applications
    .filter(
      (job) =>
        (job.status === "sent" || job.status === "test") &&
        !steps.some((step) => step.application_id === job.application_id),
    )
    .map((job) => ({ status: job.status!, appliedOn: job.applied_on }));
  const next = steps.find((step) => !step.is_past);
  const companies = new Map(applications.map((job) => [job.application_id, companyOf(job)]));
  const nextCompany = next && companies.get(next.application_id);
  const open = moving.map((job) => ({
    id: job.application_id!,
    name: `${job.title}, ${companyOf(job)}`,
    status: job.status!,
  }));
  const isEmpty = applications.length === 0 && toReview.length === 0;
  const isDone = steps.length === 0 && toReview.length === 0 && toApply === 0;

  return (
    <>
      <PhraseOfTheDay />
      <section className="grid items-start gap-10 bg-lime p-5 sm:p-8 xl:grid-cols-[1fr_38rem]">
        <div>
          <h1 className="max-w-[14ch] text-5xl leading-none sm:text-7xl">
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
          {next ? (
            <>
              <p className="mt-5 text-2xl leading-tight">
                <Link href={`/applications?card=${next.application_id}`} className={link}>
                  {next.title}
                </Link>
              </p>
              <p className="mt-2 text-lg">
                {nextCompany && (
                  <>
                    <span className="font-medium inline-block first-letter:uppercase">
                      {nextCompany}
                    </span>
                    <br />
                  </>
                )}
                <EventTime start={next.happens_at!} part="day" />
                <br />
                <EventTime
                  start={next.happens_at!}
                  end={next.ends_at}
                  hasTime={next.has_time!}
                  part="hours"
                />
              </p>
            </>
          ) : (
            <p className="mt-5 text-lg">
              {isEmpty
                ? "Add a job you found or already applied to. The jobs of the search will appear here too."
                : "The next steps of your tests, interviews and offers will appear here."}
            </p>
          )}
          <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
            {next?.url && (
              <a href={next.url} target="_blank" rel="noreferrer" className={blackButton}>
                Open {hostOf(next.url)}
              </a>
            )}
            <AddJob className={next?.url ? lineButton : blackButton} />
            {open.length > 0 && <AddStep applications={open} className={`min-h-11 ${link}`} />}
          </div>
        </div>
        <Calendar
          steps={steps.map((step) => ({
            id: step.step_id!,
            applicationId: step.application_id!,
            title: step.title!,
            company: companies.get(step.application_id) ?? "",
            url: step.url!,
            start: step.happens_at!,
            hasTime: step.has_time!,
          }))}
        />
      </section>

      <ul className="mt-6">
        {steps.map((step) => (
          <Task
            key={step.step_id}
            title={
              <Link href={`/applications?card=${step.application_id}`} className={link}>
                {step.title}
              </Link>
            }
            text={[step.job_title, step.company].filter(Boolean).join(" at ")}
            url={step.url!}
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
        <WaitingTasks applications={waiting} />
      </ul>
    </>
  );
}
