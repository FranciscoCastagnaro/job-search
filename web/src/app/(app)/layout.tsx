import Link from "next/link";

import { Logo } from "@/app/logo";
import { requireUser } from "@/lib/auth";
import { getJobs } from "@/lib/jobs";
import { getProfile } from "@/lib/profile";
import { getRuns, isActive } from "@/lib/runs";

import { LookingIcon } from "./_components/looking-icon";
import { NavLink } from "./_components/nav-link";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const [{ toReview }, profile, runs] = await Promise.all([getJobs(), getProfile(), getRuns()]);

  return (
    <>
      <header className="sticky top-0 z-10 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-2 px-5 sm:gap-x-8 pt-2 lg:py-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 font-serif text-xl whitespace-nowrap sm:text-2xl"
          >
            <LookingIcon className="size-7 shrink-0" />
            <span>
              <Logo />
            </span>
          </Link>
          {profile && (
            <div className="lg:order-3 lg:-ml-3">
              <NavLink
                href="/profile"
                label={user.name || "My profile"}
                spokenLabel={user.name && `${user.name}, my profile`}
              />
            </div>
          )}
          {/* Without a profile the other pages are closed, so there is no menu. */}
          {profile && (
            <nav
              aria-label="Main"
              className="-mx-5 flex w-[calc(100%+2.5rem)] border-b border-line px-1 min-[375px]:px-3 lg:mx-0 lg:ml-auto lg:w-auto lg:gap-5 lg:border-0 lg:px-0"
            >
              <NavLink href="/" label="Today" />
              <NavLink href="/applications" label="Applications" />
              <NavLink href="/jobs" label="Review jobs" count={toReview.length} />
              <NavLink href="/search" label="Find jobs" isWorking={isActive(runs[0])} />
            </nav>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 pt-8 pb-20 sm:pt-14">{children}</main>
    </>
  );
}
