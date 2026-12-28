"use client";

import { dayOf, daysBetween, useToday } from "@/lib/days";

export function DaysLeft({ start }: { start: string }) {
  const today = useToday();
  // The space keeps the height of the line until the browser knows the day.
  if (!today) return <>&nbsp;</>;
  const days = daysBetween(today, dayOf(new Date(start)));
  if (days < 0) return days === -1 ? "Yesterday" : `${-days} days ago`;
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}
