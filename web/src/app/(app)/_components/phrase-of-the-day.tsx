"use client";

import { daysBetween, useToday } from "@/lib/days";

const PHRASES = [
  "You only need one yes.",
  "Finding a job is a job. The pay is terrible, but the end is good.",
  "No answer is not an answer about you.",
  "Every senior was once somebody's risky hire.",
  "The right job is also looking for you. It has worse filters.",
  "Apply first. Doubt later, with coffee.",
  "Ten requirements in the posting. Three are real.",
  "A no today makes space for the one you want.",
  "You have fixed worse bugs than this.",
  "Interviews are code reviews with better clothes.",
  "Small steps count. So does one good email.",
  "They ask for a rock star. They will be happy with somebody who writes tests.",
  "Rest is part of the plan, not a break from it.",
  "Your next team does not know yet how lucky it is.",
  "One application with care beats twenty in a hurry.",
  "Being nervous means that it matters to you.",
  "Nobody remembers the interviews that went badly. Only you do.",
  "It is a match, not an exam.",
  "Today's rejection is a story for your first day.",
  "Progress is sometimes only one card moved to the right.",
  "Ask your questions too. You are also choosing.",
];

/** A different one each day, the same all day. */
export function PhraseOfTheDay() {
  const today = useToday();
  return (
    <figure className="mb-7 font-serif">
      <figcaption className="text-lg text-quiet italic">Quote of the day</figcaption>
      <blockquote className="mt-1 min-h-8 text-2xl">
        {today && `“${PHRASES[daysBetween("2026-01-01", today) % PHRASES.length]}”`}
      </blockquote>
    </figure>
  );
}
