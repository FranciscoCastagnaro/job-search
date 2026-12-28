"use client";

import { useActionState, useState } from "react";

import { field, primaryButton, secondaryButton } from "@/lib/styles";

import { decide } from "../actions";

export function DecideForm({ jobId, title }: { jobId: number; title: string }) {
  const [state, action, isPending] = useActionState(decide, null);
  const [isRejecting, setIsRejecting] = useState(false);

  return (
    <form action={action} className="mt-4">
      <input type="hidden" name="jobId" value={jobId} />
      {isRejecting ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 text-sm font-medium">
            Why not? It helps the next search.
            <input
              name="reason"
              autoFocus
              maxLength={500}
              placeholder="Optional: not my stack, low pay…"
              className={`mt-1 block w-full font-normal ${field}`}
            />
          </label>
          <div className="flex gap-2">
            <button name="decision" value="rejected" disabled={isPending} className={primaryButton}>
              {isPending ? "Saving…" : "Discard"}
            </button>
            <button type="button" onClick={() => setIsRejecting(false)} className={secondaryButton}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            name="decision"
            value="liked"
            disabled={isPending}
            aria-label={`I like it: ${title}`}
            className={primaryButton}
          >
            {isPending ? "Saving…" : "I like it"}
          </button>
          <button
            type="button"
            onClick={() => setIsRejecting(true)}
            aria-label={`Not for me: ${title}`}
            className={secondaryButton}
          >
            Not for me
          </button>
        </div>
      )}
      <Problem text={state?.error} />
    </form>
  );
}

export function RestoreForm({ jobId, title }: { jobId: number; title: string }) {
  const [state, action, isPending] = useActionState(decide, null);

  return (
    <form action={action}>
      <input type="hidden" name="jobId" value={jobId} />
      <button
        name="decision"
        value="pending"
        disabled={isPending}
        aria-label={`Move back to decide: ${title}`}
        className={secondaryButton}
      >
        Move back
      </button>
      <Problem text={state?.error} />
    </form>
  );
}

export function Problem({ text }: { text?: string }) {
  return (
    <p role="alert" className={text ? "mt-2 text-sm text-red-700" : "sr-only"}>
      {text}
    </p>
  );
}
