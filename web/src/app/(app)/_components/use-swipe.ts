"use client";

import { useRef, type PointerEvent } from "react";

const MIN_DISTANCE = 60;
/** A short but quick movement counts too, in pixels per millisecond. */
const MIN_SPEED = 0.4;
/** Before this, it can still be a tap or a scroll. */
const START = 8;
const LEAVE_MS = 160;

type Options = {
  canGo: (step: 1 | -1) => boolean;
  onSwipe: (step: 1 | -1) => void;
};

type Drag = { x: number; y: number; time: number; isMoving: boolean };

/**
 * Move between cards with a finger: the card follows it, and leaves or comes back when it is
 * released. The mouse is left out, because people use it to select text.
 */
export function useSwipe({ canGo, onSwipe }: Options) {
  const drag = useRef<Drag | null>(null);

  function comeBack(card: HTMLElement) {
    card.style.transition = "transform 200ms ease-out";
    card.style.transform = "";
    drag.current = null;
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.pointerType === "mouse" || !event.isPrimary) return;
      drag.current = {
        x: event.clientX,
        y: event.clientY,
        time: event.timeStamp,
        isMoving: false,
      };
    },

    onPointerMove(event: PointerEvent<HTMLElement>) {
      const start = drag.current;
      if (!start || !event.isPrimary) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      if (!start.isMoving) {
        if (Math.abs(x) < START || Math.abs(x) < Math.abs(y)) return;
        start.isMoving = true;
        // The card keeps receiving the finger, even outside of it.
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.style.transition = "none";
      }
      // At the first and the last job it moves only a little: there is nothing on that side.
      const distance = canGo(x < 0 ? 1 : -1) ? x : x / 4;
      event.currentTarget.style.transform = `translateX(${distance}px) rotate(${distance / 60}deg)`;
    },

    onPointerUp(event: PointerEvent<HTMLElement>) {
      const start = drag.current;
      const card = event.currentTarget;
      if (!start?.isMoving) {
        drag.current = null;
        return;
      }
      const x = event.clientX - start.x;
      const speed = Math.abs(x) / Math.max(1, event.timeStamp - start.time);
      const step = x < 0 ? 1 : -1;
      if (!canGo(step) || (Math.abs(x) < MIN_DISTANCE && speed < MIN_SPEED)) {
        comeBack(card);
        return;
      }
      drag.current = null;
      card.style.transition = `transform ${LEAVE_MS}ms ease-in`;
      card.style.transform = `translateX(${step * -110}%)`;
      setTimeout(() => {
        card.style.transition = "none";
        card.style.transform = "";
        onSwipe(step);
      }, LEAVE_MS);
    },

    // The browser took the gesture, to scroll the page.
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      comeBack(event.currentTarget);
    },
  };
}
