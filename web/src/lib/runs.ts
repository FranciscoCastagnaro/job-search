import "server-only";

import { cache } from "react";

import { requireUser } from "@/lib/auth";
import type { Tables } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

export type Run = Omit<Tables<"agent_runs">, "log">;
export type LogLine = Tables<"agent_log">;

const RECENT = 6;
// Everything except "log", which is long and only useful to look for problems.
const COLUMNS =
  "id, user_id, kind, model, spending_limit, spent, error_count, started_at, finished_at, " +
  "status, stop_requested, activity, jobs_found, jobs_evaluated, jobs_to_evaluate";

/** The last searches, the most recent first. */
export const getRuns = cache(async (): Promise<Run[]> => {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("agent_runs")
    .select(COLUMNS)
    .eq("kind", "search")
    .order("id", { ascending: false })
    .limit(RECENT)
    .overrideTypes<Run[], { merge: false }>();
  if (error) {
    throw new Error(`Could not read your searches: ${error.message}`);
  }
  return data;
});

export function isActive(run: Run | undefined): boolean {
  return run?.status === "waiting" || run?.status === "running";
}

/** What the agents did in one search, in order. */
export async function getLog(runId: number): Promise<LogLine[]> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("agent_log")
    .select("*")
    .eq("run_id", runId)
    .order("id");
  if (error) {
    throw new Error(`Could not read what the agents did: ${error.message}`);
  }
  return data;
}

export async function isWorkerOn(): Promise<boolean> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("worker_status").select("*").single();
  if (error) {
    throw new Error(`Could not ask for the worker: ${error.message}`);
  }
  return data.is_on ?? false;
}
