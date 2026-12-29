"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { dayOf } from "@/lib/days";
import { blackButton, input, select } from "@/lib/styles";

import { addJob } from "../actions";
import { DialogButton } from "./dialog-button";
import { NO_CONNECTION, Problem } from "./problem";
import { STAGES } from "./stages";

export function AddJob({ className }: { className: string }) {
  return (
    <DialogButton label="Add a job" className={className}>
      {(close) => <JobForm onSaved={close} />}
    </DialogButton>
  );
}

function JobForm({ onSaved }: { onSaved: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  // onSubmit instead of action: React empties the form after an action, even if it failed.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("today", dayOf(new Date()));
    startTransition(async () => {
      const result = await addJob(form).catch(() => NO_CONNECTION);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      onSaved();
      router.push(`/applications?card=${result.applicationId}`);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-quiet">
        For jobs you found yourself, or already applied to. After saving, you can add the next step.
      </p>
      <label>
        Link to the job
        <input
          name="url"
          type="url"
          required
          maxLength={2000}
          pattern="https://.+"
          title="The link must start with https://"
          placeholder="https://"
          className={input}
        />
      </label>
      <label>
        Job title
        <input name="title" required maxLength={200} className={input} />
      </label>
      <label>
        Company
        <input name="company" required maxLength={200} className={input} />
      </label>
      <label>
        Stage
        <select name="status" className={select}>
          {STAGES.map((stage) => (
            <option key={stage.status} value={stage.status}>
              {stage.name}
            </option>
          ))}
        </select>
      </label>
      <button disabled={isPending} className={`mt-1 w-fit ${blackButton}`}>
        {isPending ? "Saving…" : "Add job"}
      </button>
      <Problem text={error} />
    </form>
  );
}
