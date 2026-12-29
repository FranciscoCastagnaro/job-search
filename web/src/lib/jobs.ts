import "server-only";

import { cache } from "react";

import { requireUser } from "@/lib/auth";
import type { Tables } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

export type Job = Tables<"my_jobs">;
export type NextStep = Tables<"next_steps">;

/**
 * The jobs of the logged-in person, already separated by what they are for. Row Level Security
 * limits them. cache() lets the menu and the page share the same query.
 */
export const getJobs = cache(async () => {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("my_jobs")
    .select("*")
    .order("fit", { nullsFirst: false })
    .order("score", { ascending: false, nullsFirst: false })
    .order("job_id");
  if (error) {
    throw new Error(`Could not read your jobs: ${error.message}`);
  }
  // A low fit is not possible for this person: another country, or a technology they do not know.
  // It stays in the database, so the next search does not find it and pay for it again.
  const possible = data.filter((job) => job.fit !== "low");
  return {
    // For the log of the agents, which also says what was left out and why.
    all: data,
    // A closed posting is hidden, unless there is an application in progress.
    toReview: possible.filter((job) => job.decision === "pending" && job.is_open),
    applications: data.filter((job) => job.status !== null),
    discarded: possible.filter((job) => job.decision === "rejected" && job.status === null),
  };
});

/** What comes next in each application, the oldest first. The person adds these in the app. */
export async function getNextSteps(): Promise<NextStep[]> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("next_steps").select("*").order("happens_at");
  if (error) {
    throw new Error(`Could not read your next steps: ${error.message}`);
  }
  return data;
}

export function companyOf(job: Job): string {
  return [job.company, job.via_company && `via ${job.via_company}`].filter(Boolean).join(" ");
}
