"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

type Props = {
  start: string;
  end?: string | null;
  hasTime?: boolean;
  /** "short" is the day and the hour together: "Mon, Jan 4, 11:00". */
  part: "day" | "hours" | "short";
};

/** Show a date in the time zone of the browser. The server does not know which one it is. */
export function EventTime({ start, end, hasTime = true, part }: Props) {
  const isBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  if (!isBrowser) {
    return <time dateTime={start}>{part === "hours" ? "" : start.slice(0, 10)}</time>;
  }
  return <time dateTime={start}>{format(new Date(start), end, hasTime, part)}</time>;
}

function format(from: Date, end: string | null | undefined, hasTime: boolean, part: string) {
  const hour = new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (part === "day") {
    return new Intl.DateTimeFormat("en", {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(from);
  }
  if (part === "hours") {
    if (!hasTime) return "";
    return [from, ...(end ? [new Date(end)] : [])].map((date) => hour.format(date)).join(" to ");
  }
  const day = new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: "short" });
  return hasTime ? `${day.format(from)}, ${hour.format(from)}` : day.format(from);
}
