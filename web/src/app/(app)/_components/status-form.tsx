"use client";

import { useActionState, useState } from "react";

import { field, primaryButton } from "@/lib/styles";

import { changeStatus } from "../actions";
import { Problem } from "./decide-form";

const OPTIONS = [
  ["to_send", "To apply"],
  ["sent", "Applied"],
  ["test", "Technical test"],
  ["interview", "Interview"],
  ["offer", "Offer"],
  ["closed:rejected_by_company", "Closed: they said no"],
  ["closed:posting_closed", "Closed: job no longer open"],
  ["closed:withdrawn", "Closed: I withdrew"],
  ["closed:unknown", "Closed: other"],
];

type Props = { applicationId: number; current: string; title: string };

export function StatusForm({ applicationId, current, title }: Props) {
  const [state, action, isPending] = useActionState(changeStatus, null);
  const [selected, setSelected] = useState(current);

  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="applicationId" value={applicationId} />
      <div className="flex gap-2">
        <select
          name="status"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          aria-label={`Status of ${title}`}
          className={field}
        >
          {OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {/* A button, instead of saving on change: with the keyboard, moving through the
            options would save each one. */}
        {selected !== current && (
          <button disabled={isPending} className={primaryButton}>
            {isPending ? "Saving…" : "Save"}
          </button>
        )}
      </div>
      <Problem text={state?.error} />
    </form>
  );
}
