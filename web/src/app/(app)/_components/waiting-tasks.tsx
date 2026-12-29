"use client";

import Link from "next/link";

import { daysAgo, useToday } from "@/lib/days";
import { lineButton } from "@/lib/styles";

import { isLongWait } from "./applied-wait";
import { LONG_WAIT_DAYS, type Card } from "./stages";
import { Task } from "./task";

type Props = { applications: Pick<Card, "appliedOn" | "status">[] };

/** The companies that have not answered: first the ones that probably never will. */
export function WaitingTasks({ applications }: Props) {
  const today = useToday();
  const isLong = (card: Props["applications"][number]) => today !== null && isLongWait(card, today);
  const long = applications.filter(isLong).length;
  const recent = applications.filter((card) => !isLong(card));
  const oldest = recent
    .map((card) => card.appliedOn)
    .filter((day) => day !== null)
    .sort()[0];

  return (
    <>
      {long > 0 && (
        <Task
          title={`${long} without an answer for ${LONG_WAIT_DAYS} days or more`}
          text="They probably will not answer. Write to them, or close them."
        >
          <Link href="/applications" className={lineButton}>
            See {long === 1 ? "it" : "them"}
          </Link>
        </Task>
      )}
      {recent.length > 0 && (
        <Task
          title={`Waiting for ${recent.length} ${recent.length === 1 ? "answer" : "answers"}`}
          text={
            today && oldest
              ? `Nothing to do yet. The first one was sent ${daysAgo(today, oldest)}.`
              : "Nothing to do. If one of them replies, open its card and add the next step."
          }
        >
          <Link href="/applications" className={lineButton}>
            See {recent.length === 1 ? "it" : "them"}
          </Link>
        </Task>
      )}
    </>
  );
}
