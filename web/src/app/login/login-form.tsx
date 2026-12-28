"use client";

import { useActionState } from "react";

import { blackButton } from "@/lib/styles";

import { login } from "./actions";

const input = "mt-2 block h-12 w-full border-b border-black bg-transparent text-lg";

export function LoginForm() {
  const [state, action, isPending] = useActionState(login, null);

  return (
    <form action={action} className="space-y-6">
      <label className="block">
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state?.email}
          required
          className={input}
        />
      </label>
      <label className="block">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={input}
        />
      </label>
      <p role="alert" className="min-h-6 text-red-700">
        {state?.error}
      </p>
      <button disabled={isPending} className={`w-full ${blackButton}`}>
        {isPending ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}
