"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { dayOf, useToday } from "@/lib/days";
import { hostOf } from "@/lib/job-link";
import { link } from "@/lib/styles";

import { EventTime } from "./event-time";

type CalendarStep = {
  id: number;
  applicationId: number;
  title: string;
  company: string;
  url: string;
  start: string;
  hasTime: boolean;
};

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** This month and the next one. At the end of a month, what matters is in the next. */
export function Calendar({ steps }: { steps: CalendarStep[] }) {
  const today = useToday();
  return (
    // The height is kept free, so nothing jumps when the browser draws the days.
    <section aria-label="Calendar" className="min-h-72">
      {today && <Months today={today} steps={steps} />}
    </section>
  );
}

function Months({ today, steps }: { today: string; steps: CalendarStep[] }) {
  const [monthsAway, setMonthsAway] = useState(0);
  // The popover opens with the mouse over the day. A click, a tap or Enter keeps it open.
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const shown = hovered ?? pinned;

  const next = steps.map((step) => dayOf(new Date(step.start))).find((day) => day >= today);
  const stepsOn = (day: string) => steps.filter((step) => dayOf(new Date(step.start)) === day);

  function closePopover() {
    setHovered(null);
    setPinned(null);
  }

  function go(change: number) {
    setMonthsAway(monthsAway + change);
    closePopover();
  }

  useEffect(() => {
    if (!pinned) return;
    function onPointerDown(event: PointerEvent) {
      if (!(event.target as Element).closest("[data-calendar-day]")) setPinned(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [pinned]);

  return (
    <div onKeyDown={(event) => event.key === "Escape" && closePopover()}>
      <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {[monthsAway, monthsAway + 1].map((away, position) => {
          const first = firstDay(today, away);
          return (
            <table key={dayOf(first)} className="w-full table-fixed text-center tabular-nums">
              <caption className="relative pb-2 font-serif text-2xl leading-11">
                {monthName(first)}
                {position === 0 ? (
                  <MonthButton label="Previous month" side="left-0" onClick={() => go(-1)}>
                    ←
                  </MonthButton>
                ) : (
                  <MonthButton label="Next month" side="right-0" onClick={() => go(1)}>
                    →
                  </MonthButton>
                )}
              </caption>
              <thead>
                <tr>
                  {WEEKDAYS.map((weekday) => (
                    <th key={weekday} abbr={weekday} className="pb-1 text-sm font-normal">
                      {weekday.slice(0, 2)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeksOf(first).map((week, row) => (
                  <tr key={row}>
                    {week.map((day, column) =>
                      day ? (
                        <Day
                          key={day}
                          day={day}
                          isToday={day === today}
                          isWaiting={next !== undefined && day >= today && day <= next}
                          steps={stepsOn(day)}
                          column={column}
                          isOpen={day === shown}
                          onHover={(isOver) => setHovered(isOver ? day : null)}
                          onPress={() => setPinned(day === pinned ? null : day)}
                        />
                      ) : (
                        <td key={column} />
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          );
        })}
      </div>
    </div>
  );
}

function firstDay(today: string, monthsAway: number): Date {
  const [year, month] = today.split("-").map(Number);
  return new Date(year, month - 1 + monthsAway, 1);
}

function monthName(first: Date): string {
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(first);
}

/** The weeks of a month, from Monday to Sunday, with null outside the month. */
function weeksOf(first: Date): (string | null)[][] {
  const [year, month] = [first.getFullYear(), first.getMonth()];
  const empty = (first.getDay() + 6) % 7;
  const length = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: Math.ceil((empty + length) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = week * 7 + weekday - empty + 1;
      return day >= 1 && day <= length ? dayOf(new Date(year, month, day)) : null;
    }),
  );
}

type DayProps = {
  day: string;
  isToday: boolean;
  /** Between today and the next step: these days are painted, to see how many are left. */
  isWaiting: boolean;
  steps: CalendarStep[];
  /** From 0, Monday, to 6, Sunday. */
  column: number;
  isOpen: boolean;
  onHover: (isOver: boolean) => void;
  onPress: () => void;
};

function Day({ day, isToday, isWaiting, steps, column, isOpen, onHover, onPress }: DayProps) {
  const number = Number(day.slice(8));
  const circle = "mx-auto flex size-9 items-center justify-center rounded-full";

  return (
    <td className="py-0.5">
      <div className={isWaiting ? "bg-black/10" : ""}>
        {steps.length > 0 ? (
          <div
            data-calendar-day
            // Only the mouse: a finger also "enters", and then the tap would close it.
            onPointerEnter={(event) => event.pointerType === "mouse" && onHover(true)}
            onPointerLeave={(event) => event.pointerType === "mouse" && onHover(false)}
            className="relative mx-auto w-9"
          >
            <button
              onClick={onPress}
              aria-expanded={isOpen}
              aria-label={`${number}, ${steps.length} ${steps.length === 1 ? "step" : "steps"}${isToday ? ", today" : ""}`}
              className={`${circle} bg-black font-medium text-white hover:bg-neutral-700`}
            >
              {number}
            </button>
            {isOpen && <DayPopover steps={steps} column={column} />}
          </div>
        ) : (
          <span
            aria-current={isToday ? "date" : undefined}
            className={`${circle} ${isToday ? "border-2 border-black font-medium" : ""}`}
          >
            {number}
          </span>
        )}
      </div>
    </td>
  );
}

function DayPopover({ steps, column }: { steps: CalendarStep[]; column: number }) {
  // Near the sides of the month it opens towards the middle, so it never leaves the screen.
  const side = column < 3 ? "left-0" : column > 3 ? "right-0" : "left-1/2 -translate-x-1/2";
  const arrow = column < 3 ? "left-3" : column > 3 ? "right-3" : "left-1/2 -translate-x-1/2";

  return (
    // The space above is padding and not margin: the mouse can cross it without closing this.
    <div className={`absolute top-full z-20 w-64 pt-2.5 text-left ${side}`}>
      <span
        aria-hidden
        className={`absolute top-1 size-3 rotate-45 border-t border-l border-black bg-white ${arrow}`}
      />
      <ul className="popover flex flex-col gap-4 border border-black bg-white p-4 shadow-lg">
        {steps.map((step) => (
          <li key={step.id}>
            <Link
              href={`/applications?card=${step.applicationId}`}
              className={`font-serif text-xl leading-tight ${link}`}
            >
              {step.title}
            </Link>
            <span className="mt-1 block first-letter:uppercase">{step.company}</span>
            <span className="block text-sm text-quiet">
              <EventTime start={step.start} hasTime={step.hasTime} part="short" />
            </span>
            {step.url && (
              <a
                href={step.url}
                target="_blank"
                rel="noreferrer"
                className={`mt-1 inline-block text-sm ${link}`}
              >
                Open {hostOf(step.url)}
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

type MonthButtonProps = { label: string; side: string; onClick: () => void; children: string };

function MonthButton({ label, side, onClick, children }: MonthButtonProps) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className={`absolute top-0 ${side} size-11 rounded-full font-sans text-xl hover:bg-black/10`}
    >
      {children}
    </button>
  );
}
