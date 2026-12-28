const button =
  "inline-flex min-h-12 items-center justify-center rounded-full border border-black px-6 " +
  "transition-colors disabled:opacity-50";

export const blackButton = `${button} bg-black text-white hover:bg-neutral-700`;
export const lineButton = `${button} bg-transparent hover:bg-black hover:text-white`;
export const chip =
  "inline-flex min-h-11 items-center rounded-full border border-black/40 px-4 text-sm " +
  "transition-colors hover:border-black hover:bg-black hover:text-white disabled:opacity-50";
export const link = "underline decoration-1 underline-offset-4 hover:decoration-2";
export const input = "block h-12 w-full border border-black bg-white px-3";
export const textarea = "block w-full border border-black bg-white p-3";
export const select = `${input} select-arrow pr-10`;
