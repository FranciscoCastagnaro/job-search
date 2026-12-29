"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth";
import { Constants, type Enums } from "@/lib/database.types";
import { fingerprint, sourceName, urlKey } from "@/lib/job-link";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { error: string } | null;

const TRY_AGAIN = { error: "It was not saved. Try again." };
const MAX_REASON = 500;
const MAX_TITLE = 200;
const STEP_TYPES = ["interview", "test", "other"] as const;

// A Server Action is a public address: the browser can send anything. Every value is checked
// here, and the database checks again that the job belongs to this person.

function isId(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) > 0;
}

/** A real day, written as "2026-12-22". */
function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function readId(form: FormData, name: string): number | null {
  const id = Number(form.get(name));
  return isId(id) ? id : null;
}

function readText(form: FormData, name: string): string {
  return String(form.get(name) ?? "")
    .trim()
    .slice(0, MAX_TITLE);
}

function readDate(form: FormData, name: string): Date | null {
  const date = new Date(String(form.get(name)));
  return Number.isNaN(date.getTime()) ? null : date;
}

function readLink(text: string): URL | null {
  const url = URL.parse(text.trim());
  return url?.protocol === "https:" && url.hostname.includes(".") ? url : null;
}

function readOption<T extends string>(value: string | undefined, options: readonly T[]): T | null {
  return options.find((option) => option === value) ?? null;
}

export async function decide(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  await requireUser();
  const jobId = readId(form, "jobId");
  const decision = readOption(String(form.get("decision")), Constants.public.Enums.decision);
  // The form has a text box and buttons with common reasons: the last one with text wins.
  const reasons = form.getAll("reason").map((value) => String(value).trim());
  const reason = (reasons.findLast((value) => value !== "") ?? "").slice(0, MAX_REASON);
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
  revalidatePath("/", "layout");
  return null;
}

/** Only a closed application has a reason, and it always needs one. */
export async function moveApplication(
  applicationId: number,
  status: Enums<"application_status">,
  reason: Enums<"closed_reason"> | null,
  today: string,
): Promise<ActionResult> {
  await requireUser();
  const newStatus = readOption(status, Constants.public.Enums.application_status);
  const newReason = readOption(reason ?? undefined, Constants.public.Enums.closed_reason);
  if (!isId(applicationId) || !newStatus || (newStatus === "closed") !== (newReason !== null)) {
    return TRY_AGAIN;
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_application_status", {
    p_application_id: applicationId,
    p_status: newStatus,
    ...(isDay(today) ? { p_today: today } : {}),
    ...(newReason ? { p_closed_reason: newReason } : {}),
  });
  if (error) {
    return TRY_AGAIN;
  }
  revalidatePath("/", "layout");
  return null;
}

/** The day the person applied. Empty if they do not remember it. */
export async function setAppliedOn(applicationId: number, day: string): Promise<ActionResult> {
  await requireUser();
  if (!isId(applicationId) || (day !== "" && !isDay(day))) {
    return TRY_AGAIN;
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("applications")
    .update({ applied_on: day || null })
    .eq("id", applicationId)
    .select("id");
  if (error || data.length === 0) {
    return TRY_AGAIN;
  }
  revalidatePath("/", "layout");
  return null;
}

/** The app never opens the link: it only uses it to recognise a job that is already here. */
export async function addJob(
  form: FormData,
): Promise<{ applicationId: number } | { error: string }> {
  await requireUser();
  const url = readLink(String(form.get("url")));
  const title = readText(form, "title");
  const company = readText(form, "company");
  const today = String(form.get("today"));
  const status = readOption(String(form.get("status")), Constants.public.Enums.application_status);
  if (!url) {
    return { error: "Use a complete link, starting with https://" };
  }
  if (!title || !company) {
    return { error: "Write the job title and the company." };
  }
  if (!status || status === "closed") {
    return TRY_AGAIN;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_own_job", {
    p_url: url.href,
    p_url_key: urlKey(url),
    p_source: sourceName(url),
    p_fingerprint: fingerprint(title, company),
    p_title: title,
    p_company: company,
    p_status: status,
    ...(isDay(today) ? { p_today: today } : {}),
  });
  if (error) {
    return TRY_AGAIN;
  }
  revalidatePath("/", "layout");
  return { applicationId: data };
}

/** Add a step, or change the one of stepId. */
export async function saveStep(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  await requireUser();
  const title = readText(form, "title");
  const happensAt = readDate(form, "happensAt");
  const link = String(form.get("url") ?? "").trim();
  const url = link ? readLink(link) : null;
  if (!title || !happensAt) {
    return { error: "Write what it is, and choose the day." };
  }
  if (link && !url) {
    return { error: "Use a complete link, starting with https://" };
  }
  const step = {
    title,
    happens_at: happensAt.toISOString(),
    ends_at: readDate(form, "endsAt")?.toISOString() ?? null,
    has_time: form.get("hasTime") === "true",
    url: url?.href ?? "",
  };

  const supabase = await createClient();
  if (form.has("stepId")) {
    const stepId = readId(form, "stepId");
    if (!stepId) {
      return TRY_AGAIN;
    }
    // Another person's step is not an error for the database: it just finds nothing to change.
    const { data, error } = await supabase
      .from("events")
      .update(step)
      .eq("id", stepId)
      .select("id");
    if (error || data.length === 0) {
      return TRY_AGAIN;
    }
  } else {
    const applicationId = readId(form, "applicationId");
    const type = readOption(String(form.get("type")), STEP_TYPES);
    if (!applicationId || !type) {
      return TRY_AGAIN;
    }
    const { error } = await supabase
      .from("events")
      .insert({ ...step, application_id: applicationId, type });
    if (error) {
      return TRY_AGAIN;
    }
  }
  revalidatePath("/", "layout");
  return null;
}

export async function finishStep(stepId: number): Promise<ActionResult> {
  await requireUser();
  if (!isId(stepId)) {
    return TRY_AGAIN;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .update({ done_at: new Date().toISOString() })
    .eq("id", stepId)
    .select("id");
  if (error || data.length === 0) {
    return TRY_AGAIN;
  }
  revalidatePath("/", "layout");
  return null;
}
