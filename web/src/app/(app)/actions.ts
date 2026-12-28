"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { Constants, type Enums } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { error: string } | null;

const TRY_AGAIN = { error: "It was not saved. Try again." };
const MAX_REASON = 500;

// A Server Action is a public address: the browser can send anything. Every value is checked
// here, and the database checks again that the job belongs to this person.

function readId(form: FormData, name: string): number | null {
  const id = Number(form.get(name));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function readOption<T extends string>(value: string | undefined, options: readonly T[]): T | null {
  return options.find((option) => option === value) ?? null;
}

export async function decide(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  await requireUser();
  const jobId = readId(form, "jobId");
  const decision = readOption(String(form.get("decision")), Constants.public.Enums.decision);
  const reason = String(form.get("reason") ?? "").slice(0, MAX_REASON);
  if (!jobId || !decision) {
    return TRY_AGAIN;
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_job", {
    p_job_id: jobId,
    p_decision: decision,
    p_reason: reason,
  });
  if (error) {
    return TRY_AGAIN;
  }
  revalidatePath("/");
  return null;
}

/** The form sends "sent", or "closed:rejected_by_company" when it needs a reason. */
export async function changeStatus(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  await requireUser();
  const applicationId = readId(form, "applicationId");
  const [statusText, reasonText] = String(form.get("status")).split(":");
  const status = readOption(statusText, Constants.public.Enums.application_status);
  const reason: Enums<"closed_reason"> | null = readOption(
    reasonText,
    Constants.public.Enums.closed_reason,
  );
  if (!applicationId || !status || (status === "closed") !== (reason !== null)) {
    return TRY_AGAIN;
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_application_status", {
    p_application_id: applicationId,
    p_status: status,
    ...(reason ? { p_closed_reason: reason } : {}),
  });
  if (error) {
    return TRY_AGAIN;
  }
  revalidatePath("/");
  return null;
}
