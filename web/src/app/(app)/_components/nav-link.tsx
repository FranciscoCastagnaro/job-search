"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Props = {
  href: "/" | "/jobs" | "/applications" | "/search" | "/profile";
  label: string;
  /** What a screen reader says, when the label alone is not clear. */
  spokenLabel?: string;
  count?: number;
  isWorking?: boolean;
};

export function NavLink({ href, label, spokenLabel, count, isWorking }: Props) {
  const isHere = usePathname() === href;

  return (
    <Link
      href={href}
      aria-label={spokenLabel}
      aria-current={isHere ? "page" : undefined}
      className="flex min-h-11 flex-auto items-center justify-center gap-1.5 border-b-2 border-transparent px-1 text-[0.9rem] max-[359px]:text-[0.8rem] whitespace-nowrap sm:px-2 sm:text-base text-quiet hover:text-black aria-[current]:border-black aria-[current]:text-black lg:flex-none"
    >
      {href === "/profile" && <PersonIcon />}
      <span className="max-w-24 truncate sm:max-w-40">{label}</span>
      {isWorking && (
        <span role="img" aria-label="Working" className="thinking size-2.5 rounded-full bg-black" />
      )}
      {count !== undefined && count > 0 && (
        <span className="rounded-full bg-lime px-2 text-sm text-black tabular-nums">{count}</span>
      )}
    </Link>
  );
}

function PersonIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      className="size-4 shrink-0"
    >
      <circle cx="8" cy="5" r="3" />
      <path d="M2.5 14.5a5.5 5.5 0 0 1 11 0" />
    </svg>
  );
}
