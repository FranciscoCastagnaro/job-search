"use client";

import { useActionState } from "react";

import { blackButton, input } from "@/lib/styles";

import { addStep, type ActionResult } from "../actions";
import { NO_CONNECTION, Problem } from "./problem";
import type { STAGES } from "./stages";

type Props = {
  applicationId: number;
  stage: (typeof STAGES)[number];
  onSaved?: () => void;
};

export function StepForm({ applicationId, stage, onSaved }: Props) {
  const [state, action, isPending] = useActionState(
    async (previous: ActionResult, form: FormData) => {
      const result = await save(previous, form);
      if (!result) onSaved?.();
      return result;
    },
    null,
  );
  const type = stage.status === "interview" || stage.status === "test" ? stage.status : "other";

  return (
    <form action={action}>
      <input type="hidden" name="applicationId" value={applicationId} />
      <input type="hidden" name="type" value={type} />
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2">
          What
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={stage.nextStep}
            className={input}
          />
        </label>
        <label>
          Day
          <input name="date" type="date" required className={input} />
        </label>
        <label>
          Time, if you know it
          <input name="time" type="time" className={input} />
        </label>
      </div>
      <button disabled={isPending} className={`mt-4 ${blackButton}`}>
        {isPending ? "Saving…" : "Add step"}
      </button>
      <Problem text={state?.error} />
    </form>
  );
}

/** "11:00" depends on where the person is, and only the browser knows that. */
function save(previous: ActionResult, form: FormData): Promise<ActionResult> {
  const time = form.get("time");
  const happensAt = new Date(`${form.get("date")}T${time || "23:59"}`);
  form.set("happensAt", Number.isNaN(happensAt.getTime()) ? "" : happensAt.toISOString());
  form.set("hasTime", String(Boolean(time)));
  return addStep(previous, form).catch(() => NO_CONNECTION);
}
