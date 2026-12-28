"use client";

import { useActionState } from "react";

import { blackButton, chip, link } from "@/lib/styles";

import { finishStep } from "../actions";
import { CloseButton } from "./dialog-button";
import { EventTime } from "./event-time";
import { NO_CONNECTION, Problem } from "./problem";
import {
  CLOSED_REASONS,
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
        {card.status === "to_send" ? "Open the posting to apply" : "Read the full posting"}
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

      {stage && (
        <>
          <h3 className="mt-7 mb-3 text-2xl">Next step</h3>
          {/* The key gives the form the usual step of the new stage. */}
          {card.steps.length === 0 ? (
            <StepForm key={stage.status} applicationId={card.id} stage={stage} />
          ) : (
            <>
              <ul className="border-t border-black">
                {card.steps.map((step) => (
                  <StepRow key={step.id} step={step} />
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

function StepRow({ step }: { step: Step }) {
  const [state, action, isPending] = useActionState(
    () => finishStep(step.id).catch(() => NO_CONNECTION),
    null,
  );

  return (
    <li className="border-b border-line py-3">
      <form action={action} className="flex items-center justify-between gap-4">
        <p>
          {step.title}
          <br />
          <span className="text-sm text-quiet">
            <EventTime {...step} part="short" />
          </span>
        </p>
        <button disabled={isPending} aria-label={`Done: ${step.title}`} className={chip}>
          {isPending ? "Saving…" : "Done"}
        </button>
      </form>
      <Problem text={state?.error} />
    </li>
  );
}
