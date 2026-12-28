import type { Enums } from "@/lib/database.types";

export type Status = Enums<"application_status">;
export type ClosedReason = Enums<"closed_reason">;

/** The columns of the board, in the order an application goes through them. */
export const STAGES = [
  { status: "to_send", name: "To apply", color: "bg-lime", nextStep: "Apply" },
  { status: "sent", name: "Applied", color: "bg-sky", nextStep: "Ask for news" },
  { status: "test", name: "Technical test", color: "bg-peach", nextStep: "Deliver the test" },
  { status: "interview", name: "Interview", color: "bg-lilac", nextStep: "Interview" },
  { status: "offer", name: "Offer", color: "bg-sage", nextStep: "Answer the offer" },
] as const satisfies { status: Status; name: string; color: string; nextStep: string }[];

export const CLOSED_REASONS = [
  { reason: "rejected_by_company", name: "They said no" },
  { reason: "posting_closed", name: "Job no longer open" },
  { reason: "withdrawn", name: "I withdrew" },
  { reason: "unknown", name: "Other" },
] as const satisfies { reason: ClosedReason; name: string }[];

export type Step = {
  id: number;
  title: string;
  start: string;
  end: string | null;
  hasTime: boolean;
  isPast: boolean;
};

export type Card = {
  id: number;
  title: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  note: string;
  status: Status;
  closedReason: ClosedReason | null;
  steps: Step[];
};
