"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** Show a date in the time zone of the browser. The server does not know which one it is. */
export function EventTime({ start, end }: { start: string; end: string | null }) {
  const isBrowser = useSyncExternalStore(never, () => true, () => false);
  if (!isBrowser) {
    return <time dateTime={start}>{start.slice(0, 10)}</time>;
  }
  const day = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" });
  const hour = new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", hour12: false });
  const from = new Date(start);
  return (
    <time dateTime={start}>
      {day.format(from)}, {hour.format(from)}
      {end && ` to ${hour.format(new Date(end))}`}
    </time>
  );
}
