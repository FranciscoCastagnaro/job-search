import type { Metadata } from "next";

import { COUNTRIES } from "@/lib/countries";
import { getProfile } from "@/lib/profile";

import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "My profile · Job search" };

export default async function ProfilePage() {
  const profile = await getProfile();

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-5xl leading-none">{profile ? "My profile" : "Start with your CV."}</h1>
      <p className="mt-3 text-lg">
        {profile
          ? "Every search looks for jobs that fit this CV and the work you want."
          : "The app compares it with each job, to find the ones that fit you."}
      </p>
      <ProfileForm profile={profile} countries={COUNTRIES} />
    </div>
  );
}
