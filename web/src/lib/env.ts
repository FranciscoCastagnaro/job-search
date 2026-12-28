// Both values are public: the browser may see them. Row Level Security protects the data.
// The secret key must never be used in the web app.
// They are read one by one because Next.js replaces these exact names when it builds.
export const SUPABASE_URL = required(
  "NEXT_PUBLIC_SUPABASE_URL",
  process.env.NEXT_PUBLIC_SUPABASE_URL,
);
export const SUPABASE_KEY = required(
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`${name} is missing. Copy .env.example to .env.local and fill it in.`);
  }
  return value;
}
