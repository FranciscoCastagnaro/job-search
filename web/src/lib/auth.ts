import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { createClient } from "@/lib/supabase/server";

export type User = {
  id: string;
  email: string;
  /** Empty until they write it in their profile. Only to show it: anyone can change their own. */
  name: string;
};

/**
 * Return the logged-in person, or send the visitor to the login page.
 *
 * Call it in every page and every Server Action. proxy.ts also redirects visitors, but a Server
 * Action is a public address: anyone can call it directly, without going through a page.
 *
 * cache() makes several calls during the same request ask Supabase only once.
 */
export const requireUser = cache(async (): Promise<User> => {
  const supabase = await createClient();
  // getClaims checks that the session is genuine. getSession only reads the cookie, which
  // anyone could have written.
  const { data } = await supabase.auth.getClaims();
  if (!data) {
    redirect("/login");
  }
  const name: unknown = data.claims.user_metadata?.first_name;
  return {
    id: data.claims.sub,
    email: data.claims.email ?? "",
    name: typeof name === "string" ? name : "",
  };
});
