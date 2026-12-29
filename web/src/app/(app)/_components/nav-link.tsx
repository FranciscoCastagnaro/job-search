"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Props = {
  href: "/" | "/jobs" | "/applications" | "/search" | "/profile";
  label: string;
  count?: number;
  isWorking?: boolean;
};

export function NavLink({ href, label, count, isWorking }: Props) {
  const isHere = usePathname() === href;

  return (
    <Link
      href={href}
      aria-current={isHere ? "page" : undefined}
      className="flex min-h-11 flex-1 items-center justify-center gap-1.5 border-b-2 border-transparent px-1 text-[0.9rem] whitespace-nowrap sm:px-2 sm:text-base text-quiet hover:text-black aria-[current]:border-black aria-[current]:text-black sm:flex-none"
    >
      {label}
      {isWorking && (
        <span role="img" aria-label="Working" className="thinking size-2.5 rounded-full bg-black" />
      )}
      {count !== undefined && count > 0 && (
        <span className="rounded-full bg-lime px-2 text-sm text-black tabular-nums">{count}</span>
      )}
    </Link>
  );
}
