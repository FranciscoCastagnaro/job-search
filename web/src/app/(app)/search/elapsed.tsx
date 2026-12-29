"use client";

import { useEffect, useState } from "react";

/** How long the agents have been working: "4:05". */
export function Elapsed({ since }: { since: string }) {
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    const count = () =>
      setSeconds(Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 1000)));
    const first = setTimeout(count);
    const timer = setInterval(count, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [since]);

  if (seconds === null) return <>0:00</>;
  return (
    <>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </>
  );
}
