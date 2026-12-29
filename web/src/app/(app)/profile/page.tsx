import type { Metadata } from "next";

import { logout } from "@/app/login/actions";
import { requireUser } from "@/lib/auth";
import { COUNTRIES } from "@/lib/countries";
import { getProfile } from "@/lib/profile";
import { lineButton } from "@/lib/styles";

import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const [user, profile] = await Promise.all([requireUser(), getProfile()]);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-5xl leading-none">{profile ? "My profile" : "Start with your CV."}</h1>
      <p className="mt-3 text-lg">
        {profile
          ? "Every search looks for jobs that fit this CV and the work you want."
          : "The app compares it with each job, to find the ones that fit you."}
      </p>
      <ProfileForm name={user.name} profile={profile} countries={COUNTRIES} />
      <form
        action={logout}
        className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-black pt-5"
      >
        <p className="min-w-0 break-words text-quiet">You are logged in as {user.email}</p>
        <button className={lineButton}>Log out</button>
      </form>
    </div>
  );
}
