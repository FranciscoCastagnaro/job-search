import type { ReactNode } from "react";

type State = "waiting" | "working" | "finished";

type Props = {
  name: string;
  color: string;
  state: State;
  /** What it is doing now, or a summary when it is not working. */
  text: string;
  children: ReactNode;
};

/** One agent: its name, what it is doing at this moment and, below, its work. */
export function AgentPanel({ name, color, state, text, children }: Props) {
  return (
    <section aria-label={name} className={`flex flex-col p-5 sm:p-7 ${color}`}>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-medium [font-family:var(--font-sans)]">{name}</h2>
        {state === "working" && <Thinking />}
        {state === "finished" && <span aria-label="Finished">✓</span>}
      </div>
      <p
        className={`mt-3 line-clamp-3 min-h-[3.9rem] font-serif text-3xl leading-tight ${state === "working" ? "shimmer" : ""}`}
      >
        {text}
      </p>
      <div className="mt-5 flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

/** Four cards that take turns, like the ones of the board. */
function Thinking() {
  return (
    <span role="img" aria-label="Working" className="flex gap-1">
      {[0, 1, 2, 3].map((card) => (
        <span
          key={card}
          className="thinking h-4 w-3 bg-black"
          style={{ animationDelay: `${card * 160}ms` }}
        />
      ))}
    </span>
  );
}

/** The most recent first, so what is new is always in sight. */
export function Feed({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul
      aria-label={label}
      tabIndex={0}
      className="max-h-96 overflow-y-auto border-t border-black/30"
    >
      {children}
    </ul>
  );
}

export function FeedLine({ children }: { children: ReactNode }) {
  return <li className="from-top border-b border-black/15 py-2.5">{children}</li>;
}
