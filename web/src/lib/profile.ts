import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type Profile = {
  cvName: string;
  cv: string;
  goal: string;
  country: string;
  location: string;
  minSalary: string;
  exclude: string[];
};

/** The active CV and the work the person wants, or null until they save both. */
export const getProfile = cache(async (): Promise<Profile | null> => {
  await requireUser();
  const supabase = await createClient();
  const [cv, target] = await Promise.all([
    supabase.from("cvs").select("name, content").eq("is_active", true).maybeSingle(),
    supabase.from("search_targets").select("*").maybeSingle(),
  ]);
  const error = cv.error ?? target.error;
  if (error) {
    throw new Error(`Could not read your profile: ${error.message}`);
  }
  if (!cv.data || !target.data) {
    return null;
  }
  return {
    cvName: cv.data.name,
    cv: cv.data.content,
    goal: target.data.goal,
    country: target.data.country,
    location: target.data.location,
    minSalary: target.data.min_salary,
    exclude: target.data.exclude,
  };
});

/** Without a profile there is nothing to compare the jobs with, so it comes first. */
export async function requireProfile(): Promise<void> {
  if (!(await getProfile())) {
    redirect("/profile");
  }
}
