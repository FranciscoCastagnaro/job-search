import Link from "next/link";

import { logout } from "@/app/login/actions";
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
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-2 px-5 sm:gap-x-8 pt-2 sm:py-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 font-serif text-xl whitespace-nowrap sm:text-2xl"
          >
            {/* On a phone there is no space for it next to My profile and Log out. */}
            <LookingIcon className="hidden size-7 sm:block" />
            <span>
              <Logo />
            </span>
          </Link>
          <div className="flex items-center gap-3 sm:order-3 sm:-ml-3 sm:gap-5">
            {profile && <NavLink href="/profile" label="My profile" />}
            <form action={logout}>
              <button title={user.email} className="min-h-11 text-quiet hover:text-black">
                Log out
              </button>
            </form>
          </div>
          {/* Without a profile the other pages are closed, so there is no menu. */}
          {profile && (
            <nav
              aria-label="Main"
              className="-mx-5 flex w-screen border-b border-line px-3 sm:mx-0 sm:ml-auto sm:w-auto sm:gap-5 sm:border-0 sm:px-0"
            >
              <NavLink href="/" label="Today" />
              <NavLink href="/applications" label="Applications" />
              <NavLink href="/jobs" label="New jobs" count={toReview.length} />
              <NavLink href="/search" label="Search" isWorking={isActive(runs[0])} />
            </nav>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 pt-8 pb-20 sm:pt-14">{children}</main>
    </>
  );
}
