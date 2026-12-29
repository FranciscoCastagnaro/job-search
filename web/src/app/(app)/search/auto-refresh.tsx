"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Asks the server for the page again every moment, while the agents work. */
export function AutoRefresh({ milliseconds }: { milliseconds: number }) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, milliseconds);
    return () => clearInterval(timer);
  }, [router, milliseconds]);

  return null;
}
