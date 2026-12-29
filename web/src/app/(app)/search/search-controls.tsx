"use client";

import { useActionState } from "react";

import { blackButton, input, lineButton } from "@/lib/styles";

import { NO_CONNECTION, Problem } from "../_components/problem";
import { startSearch, stopSearch } from "./actions";
import { LIMITS, USUAL_LIMIT } from "./limits";

export function StartSearch() {
  const [state, action, isPending] = useActionState(
    (previous: Awaited<ReturnType<typeof startSearch>>, form: FormData) =>
      startSearch(previous, form).catch(() => NO_CONNECTION),
    null,
  );

  return (
    <form action={action}>
      <div className="flex flex-wrap items-end gap-3">
        <label>
          Spend at most
          <select
            name="limit"
            defaultValue={USUAL_LIMIT}
            className={`${input} mt-1 select-arrow w-40 rounded-full pr-10 pl-5`}
          >
            {LIMITS.map((limit) => (
              <option key={limit} value={limit}>
                {limit} USD
              </option>
            ))}
          </select>
        </label>
        <button disabled={isPending} className={blackButton}>
          {isPending ? "Starting…" : "New search"}
        </button>
      </div>
      <Problem text={state?.error} />
    </form>
  );
}

export function StopSearch({ isStopping }: { isStopping: boolean }) {
  const [state, action, isPending] = useActionState(
    () => stopSearch().catch(() => NO_CONNECTION),
    null,
  );

  return (
    <form action={action}>
      <button disabled={isPending || isStopping} className={lineButton}>
        {isPending || isStopping ? "Stopping…" : "Stop"}
      </button>
      <Problem text={state?.error} />
    </form>
  );
}
