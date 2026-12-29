"use client";

import { useActionState } from "react";

import { dayOf } from "@/lib/days";
import { blackButton, input } from "@/lib/styles";

import { saveStep, type ActionResult } from "../actions";
import { NO_CONNECTION, Problem } from "./problem";
import type { STAGES, Step } from "./stages";

type Props = {
  applicationId: number;
  stage: (typeof STAGES)[number];
  /** The step to change. Without it, the form adds a new one. */
  step?: Step;
  onSaved?: () => void;
};

export function StepForm({ applicationId, stage, step, onSaved }: Props) {
  const [state, action, isPending] = useActionState(
    async (_previous: ActionResult, form: FormData) => {
      addTimes(form, step);
      const result = await saveStep(null, form).catch(() => NO_CONNECTION);
      if (!result) onSaved?.();
      return result;
    },
    null,
  );
  const type = stage.status === "interview" || stage.status === "test" ? stage.status : "other";
  const start = step && new Date(step.start);

  return (
    <form action={action}>
      <input type="hidden" name="applicationId" value={applicationId} />
      <input type="hidden" name="type" value={type} />
      {step && <input type="hidden" name="stepId" value={step.id} />}
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2">
          What
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={step?.title ?? stage.nextStep}
            className={input}
          />
        </label>
        <label>
          Day
          <input
            name="date"
            type="date"
            required
            defaultValue={start && dayOf(start)}
            className={input}
          />
        </label>
        <label>
          Time, if you know it
          <input
            name="time"
            type="time"
            defaultValue={step?.hasTime && start ? start.toTimeString().slice(0, 5) : undefined}
            className={input}
          />
        </label>
        <label className="col-span-2">
          Link, if there is one
          <input
            name="url"
            type="url"
            maxLength={2000}
            pattern="https://.+"
            title="The link must start with https://"
            placeholder="https:// (video call, test, calendar)"
            defaultValue={step?.url}
            className={input}
          />
        </label>
      </div>
      <button disabled={isPending} className={`mt-4 ${blackButton}`}>
        {isPending ? "Saving…" : step ? "Save step" : "Add step"}
      </button>
      <Problem text={state?.error} />
    </form>
  );
}

/** "11:00" depends on where the person is, and only the browser knows that. */
function addTimes(form: FormData, step?: Step) {
  const time = form.get("time");
  const start = new Date(`${form.get("date")}T${time || "23:59"}`);
  if (Number.isNaN(start.getTime())) return;
  form.set("happensAt", start.toISOString());
  form.set("hasTime", String(Boolean(time)));
  // A step that moves to another day keeps how long it takes.
  if (time && step?.hasTime && step.end) {
    const length = Date.parse(step.end) - Date.parse(step.start);
    form.set("endsAt", new Date(start.getTime() + length).toISOString());
  }
}
