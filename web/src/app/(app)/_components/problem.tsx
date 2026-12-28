/** A Server Action fails like this when the request never arrives. */
export const NO_CONNECTION = { error: "It was not saved. Check your connection and try again." };

export function Problem({ text }: { text?: string }) {
  return (
    <p role="alert" className={text ? "mt-3 font-medium" : "sr-only"}>
      {text}
    </p>
  );
}
