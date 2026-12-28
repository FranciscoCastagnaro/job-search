"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Props = { href: "/" | "/jobs" | "/applications" | "/profile"; label: string; count?: number };

export function NavLink({ href, label, count }: Props) {
  const isHere = usePathname() === href;

  return (
    <Link
      href={href}
      aria-current={isHere ? "page" : undefined}
      className="flex min-h-11 flex-1 items-center justify-center gap-1.5 border-b-2 border-transparent px-2 whitespace-nowrap text-quiet hover:text-black aria-[current]:border-black aria-[current]:text-black sm:flex-none"
    >
      {label}
      {count !== undefined && count > 0 && (
        <span className="rounded-full bg-lime px-2 text-sm text-black tabular-nums">{count}</span>
      )}
    </Link>
  );
}
