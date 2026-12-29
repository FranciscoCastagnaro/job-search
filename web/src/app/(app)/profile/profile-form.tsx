"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ChangeEvent, type FormEvent, type ReactNode } from "react";

import {
  MAX_CV,
  MAX_EXCLUDE_TEXT,
  MAX_FILE_MB,
  MAX_GOAL,
  MAX_NAME,
  MAX_SALARY,
  MAX_SHORT,
  MIN_CV,
} from "@/lib/cv-limits";
import type { Profile } from "@/lib/profile";
import { blackButton, input, select, textarea } from "@/lib/styles";

import { NO_CONNECTION, Problem } from "../_components/problem";
import { readCv, saveProfile } from "./actions";

type Props = {
  name: string;
  profile: Profile | null;
  countries: { code: string; name: string }[];
};

export function ProfileForm({ name, profile, countries }: Props) {
  const router = useRouter();
  const [cv, setCv] = useState(profile?.cv ?? "");
  const [cvName, setCvName] = useState(profile?.cvName ?? "");
  const [fileError, setFileError] = useState<string>();
  const [error, setError] = useState<string>();
  const [isSaved, setIsSaved] = useState(false);
  const [isReading, startReading] = useTransition();
  const [isSaving, startSaving] = useTransition();

  function onChooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // So the same file can be chosen again after fixing it.
    if (!file) return;
    setFileError(undefined);
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setFileError(`The file is too big. The limit is ${MAX_FILE_MB} MB.`);
      return;
    }
    const form = new FormData();
    form.set("file", file);
    startReading(async () => {
      const result = await readCv(form).catch(() => ({
        error: "The file did not arrive. Check your connection and try again.",
      }));
      if ("error" in result) {
        setFileError(result.error);
        return;
      }
      setCv(result.text);
      setCvName(file.name);
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startSaving(async () => {
      const result = await saveProfile(form).catch(() => NO_CONNECTION);
      setError(result?.error);
      setIsSaved(!result);
      if (!result && !profile) router.push("/");
    });
  }

  return (
    <form onSubmit={onSubmit} onChange={() => setIsSaved(false)} className="mt-10">
      <input type="hidden" name="cvName" value={cvName} />
      <section className="mb-10 border-t border-black pt-5">
        <h2 className="text-3xl">You</h2>
        <Field label="Your first name">
          <input
            name="firstName"
            required
            maxLength={MAX_NAME}
            autoComplete="given-name"
            defaultValue={name}
            className={input}
          />
        </Field>
      </section>
      <section className="border-t border-black pt-5">
        <h2 className="text-3xl">Your CV</h2>
        <label className="mt-4 flex cursor-pointer flex-col items-center gap-1 border border-dashed border-black bg-lime px-5 py-8 text-center outline-offset-3 hover:border-solid has-focus-visible:outline-2">
          <span className="text-lg font-medium">
            {isReading ? "Reading your CV…" : cv ? "Choose another file" : "Choose your CV"}
          </span>
          <span className="text-sm">PDF or text, up to {MAX_FILE_MB} MB</span>
          <input
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain"
            disabled={isReading}
            onChange={onChooseFile}
            className="sr-only"
          />
        </label>
        <Problem text={fileError} />
        <Field
          label="What the agents will read"
          help="Check it, and correct it here if something is wrong. You can also paste your CV."
        >
          <textarea
            name="cv"
            required
            minLength={MIN_CV}
            maxLength={MAX_CV}
            rows={cv ? 14 : 5}
            value={cv}
            onChange={(event) => setCv(event.target.value)}
            className={`${textarea} text-sm`}
          />
        </Field>
        <p className="mt-2 text-sm text-quiet">
          Only this text is saved, not the file. The agents send it to Claude to compare it with the
          jobs, so you can delete your phone or your address.
        </p>
      </section>

      <section className="mt-10 border-t border-black pt-5">
        <h2 className="text-3xl">The work you want</h2>
        <Field label="Describe it" help="Job titles, and what you want to do or learn.">
          <textarea
            name="goal"
            required
            maxLength={MAX_GOAL}
            rows={3}
            defaultValue={profile?.goal}
            placeholder="Backend or AI engineer, building products with Python"
            className={textarea}
          />
        </Field>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="Your country">
            <select
              name="country"
              required
              defaultValue={profile?.country ?? ""}
              className={select}
            >
              <option value="" disabled>
                Choose one
              </option>
              {countries.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Minimum salary, if you have one">
            <input
              name="minSalary"
              maxLength={MAX_SALARY}
              defaultValue={profile?.minSalary}
              placeholder="2,500 USD per month"
              className={input}
            />
          </Field>
        </div>
        <Field label="Where you can work">
          <input
            name="location"
            maxLength={MAX_SHORT}
            defaultValue={profile?.location}
            placeholder="Remote, or an office in Buenos Aires"
            className={input}
          />
        </Field>
        <Field label="What you do not want" help="One per line. You can leave it empty.">
          <textarea
            name="exclude"
            maxLength={MAX_EXCLUDE_TEXT}
            rows={3}
            defaultValue={profile?.exclude.join("\n")}
            className={textarea}
          />
        </Field>
      </section>

      <button disabled={isSaving || isReading} className={`mt-8 ${blackButton}`}>
        {isSaving ? "Saving…" : profile ? "Save" : "Save and start"}
      </button>
      <Problem text={error} />
      <p role="status" className="mt-3 min-h-6">
        {isSaved && "Saved. The next search will use your CV and the work you want."}
      </p>
    </form>
  );
}

type FieldProps = { label: string; help?: string; children: ReactNode };

function Field({ label, help, children }: FieldProps) {
  return (
    <label className="mt-5 block">
      {label}
      {help && <span className="block text-sm text-quiet">{help}</span>}
      <span className="mt-1 block">{children}</span>
    </label>
  );
}
