"use client";

import { useEffect, useRef } from "react";

const EYES = [22.5, 42.5];
const EYE_Y = 36;
/** How far a pupil can move without leaving the eye. */
const MAX_MOVE = 4;
/** With the cursor closer than this, in pixels, the eyes start to look to the center. */
const NEAR = 24;

/** The drawing of icon.svg, but its eyes follow the mouse. */
export function LookingIcon({ className }: { className: string }) {
  const icon = useRef<SVGSVGElement>(null);
  const pupils = useRef<(SVGCircleElement | null)[]>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // It changes the drawing directly: the mouse moves too often to render the page each time.
    function look(event: PointerEvent) {
      const box = icon.current?.getBoundingClientRect();
      if (!box?.width) return; // Hidden on a phone.
      const scale = box.width / 64;
      EYES.forEach((eyeX, index) => {
        const x = event.clientX - (box.left + eyeX * scale);
        const y = event.clientY - (box.top + EYE_Y * scale);
        const distance = Math.hypot(x, y);
        const move = distance && (MAX_MOVE * Math.min(1, distance / NEAR)) / distance;
        pupils.current[index]?.style.setProperty(
          "transform",
          `translate(${x * move}px, ${y * move}px)`,
        );
      });
    }

    window.addEventListener("pointermove", look, { passive: true });
    return () => window.removeEventListener("pointermove", look);
  }, []);

  return (
    <svg ref={icon} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="14" className="fill-lime" />
      <path
        d="M23 20v-4a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v4"
        fill="none"
        stroke="black"
        strokeWidth="5"
      />
      <rect x="8" y="19" width="48" height="35" rx="6" />
      {EYES.map((x, index) => (
        <g key={x}>
          <circle cx={x} cy={EYE_Y} r="9" fill="white" />
          <circle
            ref={(pupil) => {
              pupils.current[index] = pupil;
            }}
            cx={x}
            cy={EYE_Y}
            r="4.5"
            // Until the mouse moves, they look at the name.
            style={{ transform: `translate(${MAX_MOVE}px, 0px)` }}
            className="transition-transform duration-100 ease-out"
          />
        </g>
      ))}
    </svg>
  );
}
