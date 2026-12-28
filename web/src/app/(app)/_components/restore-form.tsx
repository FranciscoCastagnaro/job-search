"use client";

import { useActionState } from "react";

import { lineButton } from "@/lib/styles";

import { decide } from "../actions";
import { Problem } from "./problem";

export function RestoreForm({ jobId, title }: { jobId: number; title: string }) {
  const [state, action, isPending] = useActionState(decide, null);

  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="jobId" value={jobId} />
      <button
        name="decision"
        value="pending"
        disabled={isPending}
        aria-label={`Move back to decide: ${title}`}
        className={lineButton}
      >
        Move back
      </button>
      <Problem text={state?.error} />
    </form>
  );
}
