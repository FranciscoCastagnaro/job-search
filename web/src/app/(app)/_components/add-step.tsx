"use client";

import { useState } from "react";

import { select } from "@/lib/styles";

import { DialogButton } from "./dialog-button";
import { STAGES, type Status } from "./stages";
import { StepForm } from "./step-form";

type Application = { id: number; name: string; status: Status };
type Props = { applications: Application[]; className: string };

export function AddStep({ applications, className }: Props) {
  return (
    <DialogButton label="Add a step" className={className}>
      {(close) => <ChooseApplication applications={applications} onSaved={close} />}
    </DialogButton>
  );
}

type ChooseProps = { applications: Application[]; onSaved: () => void };

function ChooseApplication({ applications, onSaved }: ChooseProps) {
  const [chosenId, setChosenId] = useState("");
  const chosen = applications.find((application) => String(application.id) === chosenId);
  const stage = STAGES.find((option) => option.status === chosen?.status);

  return (
    <>
      <label className="mb-4 block">
        For which application?
        <select
          value={chosenId}
          onChange={(event) => setChosenId(event.target.value)}
          className={select}
        >
          <option value="" disabled>
            Choose one
          </option>
          {/* The ones that are further along go first: they have more dates. */}
          {STAGES.toReversed().map(({ status, name }) => {
            const options = applications.filter((application) => application.status === status);
            return (
              options.length > 0 && (
                <optgroup key={status} label={name}>
                  {options.map((application) => (
                    <option key={application.id} value={application.id}>
                      {application.name}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
        </select>
      </label>
      {chosen && stage && (
        <StepForm key={chosen.id} applicationId={chosen.id} stage={stage} onSaved={onSaved} />
      )}
    </>
  );
}
