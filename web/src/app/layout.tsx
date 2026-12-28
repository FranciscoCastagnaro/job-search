import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Job search",
  description: "Find jobs that fit your CV and follow up on them.",
  robots: { index: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-stone-50 text-stone-900 antialiased">{children}</body>
    </html>
  );
}
