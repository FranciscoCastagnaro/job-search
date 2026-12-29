"use client";

import { daysAgo, daysBetween, useToday } from "@/lib/days";

import { LONG_WAIT_DAYS, type Card } from "./stages";

/** "Applied 6 days ago", or a warning when the company has been silent for too long. */
export function AppliedWait({ card }: { card: Pick<Card, "appliedOn" | "status"> }) {
  const today = useToday();
  if (!card.appliedOn) return "When did you apply?";
  if (!today) return <>&nbsp;</>;
  if (isLongWait(card, today)) {
    return (
      <span className="font-medium">No answer in {daysBetween(card.appliedOn, today)} days</span>
    );
  }
  return `Applied ${daysAgo(today, card.appliedOn)}`;
}

/** Only in Applied: in the other stages, the company already answered something. */
export function isLongWait(card: Pick<Card, "appliedOn" | "status">, today: string): boolean {
  return (
    card.status === "sent" &&
    card.appliedOn !== null &&
    daysBetween(card.appliedOn, today) >= LONG_WAIT_DAYS
  );
}
