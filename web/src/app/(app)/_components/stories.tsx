"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";

import type { Summary } from "@/lib/evaluation";
import { blackButton, chip, lineButton, link } from "@/lib/styles";

import { decide } from "../actions";
import { useSwipe } from "./use-swipe";
import { Problem } from "./problem";

export type Story = Summary & {
  id: number;
  title: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  /** Get on Board and Himalayas ask to be named. */
  source: string;
  fit: string;
  percent: number | null;
  concerns: string[];
  /** Only for a low fit: the reason, always in sight. */
  ruledOutBy: string | null;
};

const COLORS = ["bg-lime", "bg-sky", "bg-peach", "bg-lilac", "bg-sage"];
const REASONS = ["Not my stack", "Too senior", "Low pay", "Wrong location", "Not interesting"];
const MAX_BARS = 40;

/** New jobs one at a time, like stories. Moving never decides: only the buttons do. */
export function Stories({ stories }: { stories: Story[] }) {
  const [position, setPosition] = useState(0);
  const [animation, setAnimation] = useState("");
  // Deciding a job takes it out of the list, so the next one moves into the same position.
  const index = Math.min(position, stories.length - 1);
  const story = stories[index];
  const heading = useRef<HTMLHeadingElement>(null);
  const previousId = useRef(story.id);

  function goTo(next: number) {
    if (next >= 0 && next < stories.length) {
      setAnimation(next > index ? "from-right" : "from-left");
      setPosition(next);
    }
  }

  useEffect(() => {
    if (previousId.current !== story.id) {
      previousId.current = story.id;
      // The button that was pressed is gone: without this, the keyboard would lose its place.
      heading.current?.focus({ preventScroll: true });
    }
  }, [story.id]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const isTyping = event.target instanceof HTMLInputElement;
      if (isTyping || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowRight") goTo(index + 1);
      if (event.key === "ArrowLeft") goTo(index - 1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const swipe = useSwipe({
    canGo: (step) => index + step >= 0 && index + step < stories.length,
    onSwipe: (step) => goTo(index + step),
  });

  return (
    <section
      aria-label="New jobs"
      className="-mx-5 mt-6 grid grid-cols-[minmax(0,30rem)] items-center justify-center gap-6 overflow-x-clip px-5 sm:mt-8 lg:mx-auto lg:max-w-5xl lg:px-0 lg:grid-cols-[1fr_30rem_1fr]"
    >
      <Neighbour story={stories[index - 1]} label="Previous" onClick={() => goTo(index - 1)} />
      <article
        {...swipe}
        // Always the same size, so the buttons stay in their place from one job to the next.
        // pan-y: the browser scrolls up and down, and leaves the sideways movement to us.
        className={`flex h-[clamp(27rem,calc(100dvh-13rem),40rem)] w-full max-w-[30rem] touch-pan-y flex-col p-5 sm:p-7 ${colorOf(story)}`}
      >
        <Progress index={index} total={stories.length} />
        <div className="mt-2 flex items-center justify-between text-sm">
          <p className="tabular-nums">
            {index + 1} of {stories.length}
            {stories.length > 1 && (
              <span className="hidden pointer-coarse:inline">, swipe to move</span>
            )}
          </p>
          <div className="flex gap-1 lg:hidden">
            <Arrow label="Previous job" isOff={index === 0} onClick={() => goTo(index - 1)}>
              ←
            </Arrow>
            <Arrow
              label="Next job"
              isOff={index === stories.length - 1}
              onClick={() => goTo(index + 1)}
            >
              →
            </Arrow>
          </div>
        </div>

        {/* The key starts each job from zero, without the open box of the one before. */}
        <StoryBody key={story.id} story={story} heading={heading} animation={animation} />
      </article>
      <Neighbour story={stories[index + 1]} label="Next" onClick={() => goTo(index + 1)} />
    </section>
  );
}

function colorOf(story: Story): string {
  return COLORS[story.id % COLORS.length];
}

function Progress({ index, total }: { index: number; total: number }) {
  if (total > MAX_BARS) {
    return (
      <div aria-hidden className="h-0.5 bg-black/20">
        <div className="h-full bg-black" style={{ width: `${((index + 1) / total) * 100}%` }} />
      </div>
    );
  }
  return (
    <div aria-hidden className="flex gap-1">
      {Array.from({ length: total }, (_, bar) => (
        <div key={bar} className={`h-0.5 flex-1 ${bar <= index ? "bg-black" : "bg-black/20"}`} />
      ))}
    </div>
  );
}

type ArrowProps = {
  label: string;
  isOff: boolean;
  onClick: () => void;
  children: string;
};

function Arrow({ label, isOff, onClick, children }: ArrowProps) {
  return (
    <button
      onClick={onClick}
      disabled={isOff}
      aria-label={label}
      className="size-11 rounded-full text-xl hover:bg-black/10 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

type NeighbourProps = { story?: Story; label: string; onClick: () => void };

/** On wide screens, the job before and the one after, smaller on each side. */
function Neighbour({ story, label, onClick }: NeighbourProps) {
  if (!story) {
    return <div className="hidden lg:block" />;
  }
  return (
    <button
      onClick={onClick}
      className={`hidden h-80 flex-col justify-between p-5 text-left opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100 lg:flex ${colorOf(story)}`}
    >
      <span>{label}</span>
      <span className="line-clamp-4 font-serif text-2xl leading-tight">{story.title}</span>
    </button>
  );
}

/**
 * After a click, another button can take the same place: "Discard" where "Not for me" was, or
 * "I like it" of the next job. The second click of a double click must not press it.
 */
function isSecondClick(event: MouseEvent): boolean {
  return event.detail > 1;
}

function ignoreDoubleClick(event: MouseEvent) {
  if (isSecondClick(event)) event.preventDefault();
}

function Points({ title, items }: { title: string; items: string[] }) {
  return (
    items.length > 0 && (
      <div className="mb-4">
        <h3 className="text-xl">{title}</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          {items.map((item) => (
            <li key={item} className="first-letter:uppercase">
              {item}
            </li>
          ))}
        </ul>
      </div>
    )
  );
}

type StoryBodyProps = {
  story: Story;
  heading: RefObject<HTMLHeadingElement | null>;
  animation: string;
};

function StoryBody({ story, heading, animation }: StoryBodyProps) {
  const [state, action, isPending] = useActionState(decide, null);
  const [isRejecting, setIsRejecting] = useState(false);

  return (
    <div className={`flex min-h-0 flex-1 flex-col ${animation}`}>
      <div
        // With the reasons open there is no link here, so the keyboard needs a way to scroll it.
        tabIndex={isRejecting ? 0 : undefined}
        className="-mx-1 min-h-0 flex-1 touch-pan-y overflow-y-auto px-1"
      >
        {!isRejecting && (
          <p className="mt-4">
            {story.percent !== null && (
              <span className="mr-2 font-serif text-5xl leading-none">{story.percent}%</span>
            )}
            {story.ruledOutBy ? (
              <>
                <span className="font-serif text-5xl leading-none">{story.fit}</span>
                <span className="mt-2 block first-letter:uppercase">{story.ruledOutBy}</span>
              </>
            ) : (
              story.fit
            )}
          </p>
        )}
        <h2
          ref={heading}
          tabIndex={-1}
          className={`mt-4 leading-[1.05] outline-none sm:text-5xl ${isRejecting ? "text-2xl" : "text-4xl"}`}
        >
          {story.title}
        </h2>
        <p className="mt-3 text-lg first-letter:uppercase">{story.company}</p>
        {!isRejecting && (
          <>
            <p className="line-clamp-2">{story.location}</p>
            <p>{story.salary}</p>
            <details className="mt-5 border-t border-black/30">
              <summary className="cursor-pointer py-3">Why {story.fit.toLowerCase()}?</summary>
              <Points title="You have" items={story.strengths} />
              <Points title="You are missing" items={story.gaps} />
              <Points title="What lowers it" items={story.concerns} />
            </details>
            {/* The database only accepts links that start with https. */}
            <a
              href={story.url}
              target="_blank"
              rel="noreferrer"
              className={`mt-3 inline-block py-2 ${link}`}
            >
              Read the full posting on {story.source}
            </a>
          </>
        )}
      </div>

      {/* The keys keep React from reusing a button: "Not for me" would become "Discard" in the
          middle of the click, and send the form. */}
      {isRejecting ? (
        <form key="reason" action={action} className="pt-4">
          <input type="hidden" name="jobId" value={story.id} />
          <input type="hidden" name="decision" value="rejected" />
          <label>
            Why not? It helps the next search.
            <input
              name="reason"
              autoFocus
              maxLength={500}
              placeholder="Write it, or choose one"
              className="mt-2 mb-3 block h-12 w-full border border-black bg-white/60 px-3 placeholder:text-black/60"
            />
          </label>
          <div className="flex flex-col gap-4">
            {/* In the page the reasons go first, but the first button of the form is the one
                that Enter presses, so "Discard" comes first in the code. */}
            <div className="order-2 flex gap-2">
              <button
                disabled={isPending}
                onClick={ignoreDoubleClick}
                className={`order-2 flex-1 ${blackButton}`}
              >
                {isPending ? "Saving…" : "Discard"}
              </button>
              <button
                type="button"
                onClick={(event) => !isSecondClick(event) && setIsRejecting(false)}
                className={`flex-1 ${lineButton}`}
              >
                Cancel
              </button>
            </div>
            <div className="order-1 flex flex-wrap gap-2">
              {REASONS.map((reason) => (
                <button
                  key={reason}
                  name="reason"
                  value={reason}
                  disabled={isPending}
                  onClick={ignoreDoubleClick}
                  className={chip}
                >
                  {reason}
                </button>
              ))}
            </div>
          </div>
          <Problem text={state?.error} />
        </form>
      ) : (
        <form key="choices" action={action} className="pt-4">
          <input type="hidden" name="jobId" value={story.id} />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setIsRejecting(true)}
              className={`flex-1 ${lineButton}`}
            >
              Not for me
            </button>
            <button
              name="decision"
              value="liked"
              disabled={isPending}
              onClick={ignoreDoubleClick}
              className={`flex-1 ${blackButton}`}
            >
              {isPending ? "Saving…" : "I like it"}
            </button>
          </div>
          <Problem text={state?.error} />
        </form>
      )}
    </div>
  );
}
