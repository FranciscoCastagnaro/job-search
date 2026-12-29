"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** A day as "2027-01-04", in the time zone of the browser. */
export function dayOf(date: Date): string {
  const [year, month, day] = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}

/** Today for the person, or null on the server, which does not know their time zone. */
export function useToday(): string | null {
  return useSyncExternalStore(
    never,
    () => dayOf(new Date()),
    () => null,
  );
}

/** How many days ago a day was, in words. */
export function daysAgo(today: string, day: string): string {
  const days = daysBetween(day, today);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

/** Whole days between two days. In UTC every day has 24 hours, so summer time adds nothing. */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}
