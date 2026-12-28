import "server-only";

import { requireUser } from "@/lib/auth";
import type { Enums, Tables } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

export type Job = Tables<"my_jobs">;
export type UpcomingEvent = Tables<"upcoming_events">;
export type Status = Enums<"application_status">;

/** Everything the home page shows. Row Level Security limits it to the logged-in person. */
export async function getHome() {
  await requireUser();
  const supabase = await createClient();
  const [jobs, events] = await Promise.all([
    supabase
      .from("my_jobs")
      .select("*")
      .order("fit", { nullsFirst: false })
      .order("score", { ascending: false, nullsFirst: false })
      .order("job_id"),
    supabase.from("upcoming_events").select("*").order("happens_at"),
  ]);
  const error = jobs.error ?? events.error;
  if (error) {
    throw new Error(`Could not read your jobs: ${error.message}`);
  }
  const all = jobs.data ?? [];
  return {
    events: events.data ?? [],
    // A closed posting is hidden, unless there is an application in progress.
    toDecide: all.filter((job) => job.decision === "pending" && job.is_open),
    applications: all.filter((job) => job.status !== null),
    discarded: all.filter((job) => job.decision === "rejected" && job.status === null),
  };
}
