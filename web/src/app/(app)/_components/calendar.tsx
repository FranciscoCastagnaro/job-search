"use client";

import Link from "next/link";
import { useState } from "react";

import { dayOf, useToday } from "@/lib/days";
import { link } from "@/lib/styles";

import { EventTime } from "./event-time";

type CalendarStep = {
  id: number;
  applicationId: number;
  title: string;
  start: string;
  hasTime: boolean;
};

const WEEKS = 5;
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function Calendar({ steps }: { steps: CalendarStep[] }) {
  const today = useToday();
  return (
    // The height is kept free, so nothing jumps when the browser draws the days.
    <section aria-label="Calendar" className="min-h-80 border-t border-black pt-4">
      {today && <Weeks today={today} steps={steps} />}
    </section>
  );
}

function Weeks({ today, steps }: { today: string; steps: CalendarStep[] }) {
  const [page, setPage] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);

  const weeks = weeksFrom(today, page * WEEKS);
  const name = nameOf(weeks[0][0], weeks[WEEKS - 1][6]);
  const next = steps.map((step) => dayOf(new Date(step.start))).find((day) => day >= today);

  const stepsOn = (day: string) => steps.filter((step) => dayOf(new Date(step.start)) === day);

  function go(change: number) {
    setPage(page + change);
    setChosen(null);
  }

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <h2 aria-live="polite" className="text-2xl">
          {name}
        </h2>
        <div className="flex">
          <PageButton label="Previous weeks" arrow="←" onClick={() => go(-1)} />
          <PageButton label="Next weeks" arrow="→" onClick={() => go(1)} />
        </div>
      </div>
      <table className="w-full table-fixed text-center tabular-nums">
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th key={weekday} abbr={weekday} className="pb-1 text-sm font-normal text-quiet">
                {weekday.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => (
                <Day
                  key={day}
                  day={day}
                  isToday={day === today}
                  isWaiting={next !== undefined && day >= today && day <= next}
                  count={stepsOn(day).length}
                  isChosen={day === chosen}
                  onChoose={() => setChosen(day === chosen ? null : day)}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div aria-live="polite">
        {chosen && (
          <ul className="mt-3 flex flex-col gap-2 bg-lime p-3 text-sm">
            {stepsOn(chosen).map((step) => (
              <li key={step.id}>
                <Link href={`/applications?card=${step.applicationId}`} className={link}>
                  {step.title}
                </Link>{" "}
                <EventTime start={step.start} hasTime={step.hasTime} part="hours" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/**
 * Full weeks, from Monday to Sunday, starting with this one. A calendar by months would hide next
 * Monday on the last days of the month.
 */
function weeksFrom(today: string, weeksAway: number): string[][] {
  const [year, month, day] = today.split("-").map(Number);
  const monday = day - ((new Date(year, month - 1, day).getDay() + 6) % 7);
  return Array.from({ length: WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) =>
      dayOf(new Date(year, month - 1, monday + (weeksAway + week) * 7 + weekday)),
    ),
  );
}

function monthOf(day: string, style: "short" | "long"): string {
  return new Intl.DateTimeFormat("en", { month: style, timeZone: "UTC" }).format(new Date(day));
}

/** "January 2027", or "December to January 2027". */
function nameOf(first: string, last: string): string {
  const [from, to] = [monthOf(first, "long"), monthOf(last, "long")];
  return `${from === to ? "" : `${from} to `}${to} ${last.slice(0, 4)}`;
}

type DayProps = {
  day: string;
  isToday: boolean;
  /** Between today and the next step: these days are painted, to see how many are left. */
  isWaiting: boolean;
  count: number;
  isChosen: boolean;
  onChoose: () => void;
};

function Day({ day, isToday, isWaiting, count, isChosen, onChoose }: DayProps) {
  const number = Number(day.slice(8));
  const text = (
    <>
      {number === 1 && <span className="text-[0.65rem] leading-none">{monthOf(day, "short")}</span>}
      <span className={number === 1 ? "leading-none" : ""}>{number}</span>
    </>
  );
  const circle = "mx-auto flex size-10 flex-col items-center justify-center rounded-full";

  return (
    <td className="py-0.5">
      <div className={isWaiting ? "bg-neutral-200" : ""}>
        {count > 0 ? (
          <button
            onClick={onChoose}
            aria-expanded={isChosen}
            aria-label={`${monthOf(day, "long")} ${number}, ${count} ${count === 1 ? "step" : "steps"}${isToday ? ", today" : ""}`}
            className={`${circle} border bg-lime font-medium hover:border-black ${isToday || isChosen ? "border-black" : "border-transparent"}`}
          >
            {text}
          </button>
        ) : (
          <span
            aria-current={isToday ? "date" : undefined}
            className={`${circle} ${isToday ? "bg-black text-white" : ""}`}
          >
            {text}
          </span>
        )}
      </div>
    </td>
  );
}

type PageButtonProps = { label: string; arrow: string; onClick: () => void };

function PageButton({ label, arrow, onClick }: PageButtonProps) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="size-11 rounded-full text-xl hover:bg-black/10"
    >
      {arrow}
    </button>
  );
}
