import type { Json } from "@/lib/database.types";

export type Summary = { strengths: string[]; gaps: string[] };

type JsonObject = { [key: string]: Json | undefined };

function isObject(value: Json | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Turn a saved evaluation into two short lists. There are two kinds: the evaluator's, with a
 * list of requirements, and the notes imported from the old tracker.
 */
export function summarize(evaluation: Json | null): Summary {
  if (!isObject(evaluation ?? undefined)) {
    return { strengths: [], gaps: [] };
  }
  const data = evaluation as JsonObject;
  if (data.source === "tracker") {
    return { strengths: texts([data.why]), gaps: texts([data.missing]) };
  }
  const requirements = Array.isArray(data.requirements) ? data.requirements.filter(isObject) : [];
  const required = requirements.filter(
    (item) => item.importance === "required" && item.kind !== "other",
  );
  const named = (match: string) =>
    texts(required.filter((item) => item.match === match).map((item) => item.name));
  return { strengths: named("full"), gaps: named("none") };
}

function texts(values: (Json | undefined)[]): string[] {
  return values.filter((value): value is string => typeof value === "string" && value !== "");
}
