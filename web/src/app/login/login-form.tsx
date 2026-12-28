"use client";

import { useActionState } from "react";

import { login } from "./actions";

const inputStyle =
  "mt-1 block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-base " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-700";

export function LoginForm() {
  const [state, action, isPending] = useActionState(login, null);

  return (
    <form action={action} className="space-y-4">
      <label className="block text-sm font-medium">
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state?.email}
          required
          className={inputStyle}
        />
      </label>
      <label className="block text-sm font-medium">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputStyle}
        />
      </label>
      <p role="alert" className="min-h-5 text-sm text-red-700">
        {state?.error}
      </p>
      <button
        disabled={isPending}
        className="w-full rounded-md bg-emerald-800 px-4 py-2.5 font-medium text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60"
      >
        {isPending ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}
