import { logout } from "@/app/login/actions";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();

  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-3">
          <span className="font-semibold">Job search</span>
          <form action={logout} className="flex min-w-0 items-center gap-4 text-sm">
            <span className="truncate text-stone-600">{user.email}</span>
            <button className="shrink-0 rounded-md px-2 py-1 underline underline-offset-4 hover:text-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-700">
              Log out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-8">{children}</main>
    </>
  );
}
