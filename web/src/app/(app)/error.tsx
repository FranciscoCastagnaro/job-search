"use client";

import { blackButton } from "@/lib/styles";

export default function AppError() {
  return (
    <div role="alert">
      <h1 className="text-5xl">This page did not load.</h1>
      <p className="mt-3 mb-8">Your data is safe. Try again in a moment.</p>
      <button onClick={() => window.location.reload()} className={blackButton}>
        Try again
      </button>
    </div>
  );
}
