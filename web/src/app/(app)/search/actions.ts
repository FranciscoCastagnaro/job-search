"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

import type { ActionResult } from "../actions";
import { LIMITS } from "./limits";

const TRY_AGAIN = { error: "It did not work. Try again." };
/** What start_search answers when it says no. */
const REASONS: Record<string, string> = {
  "23505": "There is already a search in progress.",
  "54000": "Five searches in one day is the maximum. Try again tomorrow.",
  P0002: "Complete your profile first.",
};

/** Leaves a request in the database. The worker does the search: it is not done here. */
export async function startSearch(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  await requireUser();
  const limit = LIMITS.find((option) => String(option) === form.get("limit"));
  if (!limit) {
    return TRY_AGAIN;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_search", { p_limit: limit });
  if (error) {
    return { error: REASONS[error.code] ?? TRY_AGAIN.error };
  }
  revalidatePath("/", "layout");
  return null;
}

export async function stopSearch(): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("stop_search");
  if (error) {
    return TRY_AGAIN;
  }
  revalidatePath("/", "layout");
  return null;
}
