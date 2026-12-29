"use server";

import { revalidatePath } from "next/cache";
import { extractText, getDocumentProxy } from "unpdf";

import { requireUser } from "@/lib/auth";
import { COUNTRIES } from "@/lib/countries";
import {
  MAX_CV,
  MAX_EXCLUDE,
  MAX_EXCLUDE_TEXT,
  MAX_FILE_MB,
  MAX_GOAL,
  MAX_NAME,
  MAX_SALARY,
  MAX_SHORT,
  MIN_CV,
} from "@/lib/cv-limits";
import { createClient } from "@/lib/supabase/server";

const MAX_PAGES = 20;

/** Take the text out of a CV. Nothing is saved here: the person checks the text first. */
export async function readCv(form: FormData): Promise<{ text: string } | { error: string }> {
  await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Choose a file." };
  }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    return { error: `The file is too big. The limit is ${MAX_FILE_MB} MB.` };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  // The content says what the file is: anyone can change the name of a file.
  if (new TextDecoder("latin1").decode(bytes.slice(0, 1024)).includes("%PDF-")) {
    try {
      const pdf = await getDocumentProxy(bytes);
      if (pdf.numPages > MAX_PAGES) {
        return { error: `The PDF has more than ${MAX_PAGES} pages. Is it your CV?` };
      }
      text = (await extractText(pdf)).text.join("\n\n");
    } catch {
      return { error: "This PDF could not be opened. If it has a password, remove it first." };
    }
  } else {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return { error: "Use a PDF or a text file. In Word, choose “Save as PDF”." };
    }
  }

  text = clean(text);
  if (text.length < MIN_CV) {
    return {
      error: "There is almost no text in this file. If it is a scan, paste the text below.",
    };
  }
  return { text: text.slice(0, MAX_CV) };
}

export async function saveProfile(form: FormData): Promise<{ error: string } | null> {
  const user = await requireUser();
  const read = (name: string, max: number) => clean(String(form.get(name) ?? "")).slice(0, max);

  const firstName = read("firstName", MAX_NAME);
  const cv = read("cv", MAX_CV);
  const goal = read("goal", MAX_GOAL);
  const country = COUNTRIES.find((option) => option.code === form.get("country"))?.code;
  const exclude = read("exclude", MAX_EXCLUDE_TEXT)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_EXCLUDE);
  if (!firstName) {
    return { error: "Write your first name." };
  }
  if (cv.length < MIN_CV) {
    return { error: "Your CV is missing, or it is too short to compare it with a job." };
  }
  if (!goal || !country) {
    return { error: "Write the work you want, and choose your country." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_profile", {
    p_cv_name: read("cvName", MAX_SHORT) || "My CV",
    p_cv: cv,
    p_goal: goal,
    p_country: country,
    p_location: read("location", MAX_SHORT),
    p_min_salary: read("minSalary", MAX_SALARY),
    p_exclude: exclude,
  });
  if (error) {
    return { error: "It was not saved. Try again." };
  }
  if (firstName !== user.name) {
    // The name is part of the account. The session has a copy of it, so it needs a new one.
    const saved = await supabase.auth.updateUser({ data: { first_name: firstName } });
    const renewed = saved.error ? saved : await supabase.auth.refreshSession();
    if (renewed.error) {
      return { error: "Your CV was saved, but your name was not. Try again." };
    }
  }
  revalidatePath("/", "layout");
  return null;
}

/** Forms send line breaks as \r\n, and Postgres does not accept the character 0. */
function clean(text: string): string {
  return text.replaceAll("\r\n", "\n").replaceAll("\0", "").trim();
}
