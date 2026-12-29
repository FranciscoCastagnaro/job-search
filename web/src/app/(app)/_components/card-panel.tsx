"use client";

import { useActionState, useState } from "react";

import { daysAgo, daysBetween, useToday } from "@/lib/days";
import { hostOf } from "@/lib/job-link";
import { blackButton, chip, input, link } from "@/lib/styles";

import { finishStep, setAppliedOn } from "../actions";
import { isLongWait } from "./applied-wait";
import { CloseButton } from "./dialog-button";
import { EventTime } from "./event-time";
import { NO_CONNECTION, Problem } from "./problem";
import {
  CLOSED_REASONS,
  isMoving,
  STAGES,
  type Card,
  type ClosedReason,
  type Status,
  type Step,
} from "./stages";
import { StepForm } from "./step-form";

const chosen = "aria-pressed:border-black aria-pressed:bg-black aria-pressed:text-white";

type Props = {
  card: Card;
  error?: string;
  onMove: (status: Status, reason?: ClosedReason) => void;
  onClose: () => void;
};

export function CardPanel({ card, error, onMove, onClose }: Props) {
  const stage = STAGES.find((option) => option.status === card.status);

  return (
    <div className="p-5 sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <h2 id="card-title" tabIndex={-1} className="text-4xl leading-[1.05] outline-none">
          {card.title}
        </h2>
        <CloseButton onClick={onClose} />
      </div>
      <p className="mt-2 text-lg first-letter:uppercase">{card.company}</p>
      <p className="text-quiet">{card.location}</p>
      <p className="text-quiet">{card.salary}</p>
      {/* The database only accepts links that start with https. */}
      <a
        href={card.url}
        target="_blank"
        rel="noreferrer"
        className={card.status === "to_send" ? `mt-4 ${blackButton}` : `inline-block py-2 ${link}`}
      >
        {card.status === "to_send"
          ? "Open the posting to apply"
          : `Read the full posting on ${card.source || hostOf(card.url)}`}
      </a>
      {card.note && <p className="mt-2 bg-neutral-100 p-3 text-sm">{card.note}</p>}

      <h3 className="mt-7 mb-3 text-2xl">Stage</h3>
      <div className="flex flex-wrap gap-2">
        {STAGES.map((option) => (
          <button
            key={option.status}
            aria-pressed={option.status === card.status}
            onClick={() => onMove(option.status)}
            className={`${chip} ${chosen}`}
          >
            {option.name}
          </button>
        ))}
      </div>
      <Problem text={error} />
      {card.status !== "to_send" && (
        // The key starts the form again when the day changes in the database.
        <AppliedOn key={card.appliedOn} card={card} />
      )}

      {stage && (
        <>
          <h3 className="mt-7 mb-3 text-2xl">Next step</h3>
          {!isMoving(card.status) && (
            <p className="-mt-2 mb-3 text-quiet">
              You will see it on the board. Today shows steps from Technical test on.
            </p>
          )}
          {/* The key gives the form the usual step of the new stage. */}
          {card.steps.length === 0 ? (
            <StepForm key={stage.status} applicationId={card.id} stage={stage} />
          ) : (
            <>
              <ul className="border-t border-black">
                {card.steps.map((step) => (
                  <StepRow key={step.id} step={step} applicationId={card.id} stage={stage} />
                ))}
              </ul>
              <details>
                <summary className="w-fit cursor-pointer py-3">Add another step</summary>
                <StepForm key={stage.status} applicationId={card.id} stage={stage} />
              </details>
            </>
          )}
        </>
      )}

      <h3 className="mt-7 mb-3 text-2xl">{stage ? "Is it over?" : "Closed"}</h3>
      <div className="flex flex-wrap gap-2">
        {CLOSED_REASONS.map(({ reason, name }) => (
          <button
            key={reason}
            aria-pressed={reason === card.closedReason}
            onClick={() => onMove("closed", reason)}
            className={`${chip} ${chosen}`}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function AppliedOn({ card }: { card: Card }) {
  const today = useToday();
  const [day, setDay] = useState(card.appliedOn ?? "");
  const [state, action, isPending] = useActionState(
    () => setAppliedOn(card.id, day).catch(() => NO_CONNECTION),
    null,
  );
  const isLong = today !== null && isLongWait(card, today);

  return (
    <form action={action} className="mt-7">
      <label>
        <span className="font-serif text-2xl">When you applied</span>
        <span className="mt-3 flex flex-wrap items-center gap-3">
          <input
            type="date"
            value={day}
            max={today ?? undefined}
            onChange={(event) => setDay(event.target.value)}
            className={`${input} max-w-48`}
          />
          {day === (card.appliedOn ?? "") ? (
            day && today && <span>{daysAgo(today, day)}</span>
          ) : (
            <button disabled={isPending} className={blackButton}>
              {isPending ? "Saving…" : "Save day"}
            </button>
          )}
        </span>
      </label>
      {isLong && (
        <p className="mt-3 bg-peach p-3">
          They have not answered in {daysBetween(card.appliedOn!, today)} days. You can write to
          them, or close it below as “They never answered”. If they write later, you can open it
          again.
        </p>
      )}
      <Problem text={state?.error} />
    </form>
  );
}

type StepRowProps = { step: Step; applicationId: number; stage: (typeof STAGES)[number] };

function StepRow({ step, applicationId, stage }: StepRowProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [state, action, isPending] = useActionState(
    () => finishStep(step.id).catch(() => NO_CONNECTION),
    null,
  );

  return (
    <li className="border-b border-line py-3">
      <div className="flex items-center justify-between gap-4">
        <p>
          {step.title}
          <br />
          <span className="text-sm text-quiet">
            <EventTime {...step} part="short" />
          </span>
        </p>
        <form action={action} className="flex shrink-0 gap-2">
          <button
            type="button"
            aria-expanded={isEditing}
            aria-label={`${isEditing ? "Cancel" : "Change"}: ${step.title}`}
            onClick={() => setIsEditing(!isEditing)}
            className={chip}
          >
            {isEditing ? "Cancel" : "Change"}
          </button>
          <button disabled={isPending} aria-label={`Done: ${step.title}`} className={chip}>
            {isPending ? "Saving…" : "Done"}
          </button>
        </form>
      </div>
      {step.url && (
        <a href={step.url} target="_blank" rel="noreferrer" className={`${link} break-all`}>
          {hostOf(step.url)}
        </a>
      )}
      {isEditing && (
        <div className="py-4">
          <StepForm
            applicationId={applicationId}
            stage={stage}
            step={step}
            onSaved={() => setIsEditing(false)}
          />
        </div>
      )}
      <Problem text={state?.error} />
    </li>
  );
}
