"use client";

import { useSearchParams } from "next/navigation";
import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type DragEvent,
  type MouseEvent,
} from "react";

import { dayOf } from "@/lib/days";

import { moveApplication } from "../actions";
import { AppliedWait } from "./applied-wait";
import { CardPanel } from "./card-panel";
import { throwConfetti } from "./confetti";
import { EventTime } from "./event-time";
import { NO_CONNECTION, Problem } from "./problem";
import { CLOSED_REASONS, STAGES, type Card, type ClosedReason, type Status } from "./stages";

type Move = { id: number; status: Status; closedReason: ClosedReason | null };

export function Board({ cards }: { cards: Card[] }) {
  // The card moves at once, and goes back by itself if it could not be saved.
  const [shown, showMove] = useOptimistic(cards, (current, { id, ...change }: Move) =>
    current.map((card) => (card.id === id ? { ...card, ...change } : card)),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [news, setNews] = useState("");
  const [dragged, setDragged] = useState<number | null>(null);

  // The open card is in the address, so Today can link to it and "back" closes it.
  const openId = Number(useSearchParams().get("card"));
  const openCard = shown.find((card) => card.id === openId);
  const dialog = useRef<HTMLDialogElement>(null);
  const shouldAskDate = useRef(false);

  useEffect(() => {
    if (!openCard) {
      dialog.current?.close();
    } else if (!dialog.current?.open) {
      dialog.current?.showModal();
      const first = shouldAskDate.current ? "[name=date]" : "h2";
      dialog.current?.querySelector<HTMLElement>(first)?.focus();
      shouldAskDate.current = false;
    }
  }, [openCard]);

  function open(id: number) {
    window.history.pushState(null, "", `?card=${id}`);
  }

  function close() {
    if (!openId) return;
    window.history.pushState(null, "", window.location.pathname);
    // The card may be in another column now, so the browser cannot return to it alone.
    document.getElementById(`card-${openId}`)?.focus();
  }

  function move(card: Card, status: Status, closedReason: ClosedReason | null = null) {
    if (card.status === status && card.closedReason === closedReason) return;
    const stage = STAGES.find((option) => option.status === status);
    startTransition(async () => {
      showMove({ id: card.id, status, closedReason });
      const result = await moveApplication(card.id, status, closedReason, dayOf(new Date())).catch(
        () => NO_CONNECTION,
      );
      setError(result?.error);
      setNews(result ? "" : `${card.title} moved to ${stage?.name ?? "Closed"}`);
      // Only when it is saved: nobody wants a party that is taken back.
      if (!result && status === "offer" && card.status !== "offer") throwConfetti();
    });
  }

  function drop(status: Status) {
    const card = shown.find((option) => option.id === dragged);
    setDragged(null);
    if (!card || card.status === status) return;
    move(card, status);
    // These two stages almost always have a date, and this is when the person knows it.
    if ((status === "interview" || status === "test") && card.steps.length === 0) {
      shouldAskDate.current = true;
      open(card.id);
    }
  }

  const closed = shown.filter((card) => card.status === "closed");

  return (
    <>
      <Problem text={openCard ? undefined : error} />
      <p role="status" className="sr-only">
        {news}
      </p>
      <div className="-mx-5 mt-8 grid snap-x scroll-px-5 auto-cols-[80%] grid-flow-col gap-3 overflow-x-auto px-5 pt-1 pb-6 sm:auto-cols-[minmax(13rem,1fr)]">
        {STAGES.map((stage) => (
          <Column
            key={stage.status}
            stage={stage}
            cards={inOrder(shown.filter((card) => card.status === stage.status))}
            isDragging={dragged !== null}
            onDrop={() => drop(stage.status)}
            onDragStart={setDragged}
            onOpen={open}
          />
        ))}
      </div>

      {closed.length > 0 && (
        <details className="mt-6 border-t border-line">
          <summary className="w-fit cursor-pointer py-4 text-quiet hover:text-black">
            Closed ({closed.length})
          </summary>
          <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {closed.map((card) => (
              <li key={card.id} className="flex">
                <CardLink card={card} color="bg-neutral-100" onOpen={open}>
                  {CLOSED_REASONS.find((option) => option.reason === card.closedReason)?.name}
                </CardLink>
              </li>
            ))}
          </ul>
        </details>
      )}

      <dialog
        ref={dialog}
        onClose={close}
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        aria-labelledby="card-title"
        className="m-auto max-h-[calc(100dvh-1.5rem)] w-[min(36rem,calc(100vw-1.5rem))] backdrop:bg-black/40"
      >
        {openCard && (
          <CardPanel
            key={openCard.id}
            card={openCard}
            error={error}
            onMove={(status, reason) => move(openCard, status, reason)}
            onClose={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </>
  );
}

/** The longest wait goes first. Before applying there is no wait, so nothing changes. */
function inOrder(cards: Card[]): Card[] {
  return cards.toSorted((one, other) =>
    (one.appliedOn ?? "9999").localeCompare(other.appliedOn ?? "9999"),
  );
}

type ColumnProps = {
  stage: (typeof STAGES)[number];
  cards: Card[];
  isDragging: boolean;
  onDrop: () => void;
  onDragStart: (id: number | null) => void;
  onOpen: (id: number) => void;
};

function Column({ stage, cards, isDragging, onDrop, onDragStart, onOpen }: ColumnProps) {
  const [isOver, setIsOver] = useState(false);

  function onDragOver(event: DragEvent) {
    if (!isDragging) return;
    event.preventDefault(); // Without this, the browser does not let anything drop here.
    setIsOver(true);
  }

  return (
    <section
      aria-label={stage.name}
      onDragOver={onDragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        onDrop();
      }}
      className={`flex min-h-80 snap-start flex-col ${isOver ? "bg-neutral-100 outline-2 outline-black outline-dashed" : ""}`}
    >
      <h2 className="flex items-baseline justify-between border-t border-black pt-2 pb-3 text-2xl">
        {stage.name}
        <span className="font-sans text-sm text-quiet tabular-nums">{cards.length}</span>
      </h2>
      <ul className="flex flex-col gap-2">
        {cards.map((card) => (
          <li key={card.id} className="flex">
            <CardLink card={card} color={stage.color} onOpen={onOpen} onDragStart={onDragStart}>
              {card.steps[0] ? (
                <>
                  <span className="line-clamp-2">{card.steps[0].title}</span>
                  <span className="font-medium">
                    {card.steps[0].isPast ? (
                      "How did it go?"
                    ) : (
                      <EventTime {...card.steps[0]} part="short" />
                    )}
                  </span>
                </>
              ) : (
                card.status !== "to_send" && <AppliedWait card={card} />
              )}
            </CardLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

type CardLinkProps = {
  card: Card;
  color: string;
  onOpen: (id: number) => void;
  onDragStart?: (id: number | null) => void;
  children: React.ReactNode;
};

/** A link and not a button: Firefox does not let people drag buttons. */
function CardLink({ card, color, onOpen, onDragStart, children }: CardLinkProps) {
  function onClick(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return; // Open in another tab.
    event.preventDefault();
    onOpen(card.id);
  }

  return (
    <a
      id={`card-${card.id}`}
      href={`?card=${card.id}`}
      onClick={onClick}
      draggable={onDragStart !== undefined}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        onDragStart?.(card.id);
      }}
      onDragEnd={() => onDragStart?.(null)}
      className={`flex w-full flex-col p-3.5 -outline-offset-2 hover:outline hover:outline-black ${color}`}
    >
      <span className="line-clamp-3 font-serif text-xl leading-tight">{card.title}</span>
      <span className="mt-1 line-clamp-1 text-sm first-letter:uppercase">{card.company}</span>
      {children && (
        <span className="mt-3 flex flex-col border-t border-black/30 pt-2 text-sm">{children}</span>
      )}
    </a>
  );
}
