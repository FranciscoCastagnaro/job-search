import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Job search</h1>
      <LoginForm />
    </main>
  );
}
