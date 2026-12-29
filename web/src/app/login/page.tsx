import { APP_NAME } from "@/lib/app-name";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center gap-12 px-5 py-12 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className="font-serif text-2xl">{APP_NAME}</p>
        <h1 className="mt-10 max-w-[12ch] text-6xl leading-[0.98] sm:text-7xl">
          Find work that fits your CV.
        </h1>
        <p className="mt-5 max-w-[40ch] text-lg">
          New jobs every week, compared with your CV, and one place to follow up on them.
        </p>
      </div>
      <div className="w-full max-w-sm">
        <LoginForm />
      </div>
    </main>
  );
}
