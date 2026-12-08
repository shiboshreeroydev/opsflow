import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpsFlow — Autonomous Procurement & Vendor Operations",
  description:
    "OpsFlow integrates with Meta Muse as an autonomous procurement and vendor-operations platform, with human-in-the-loop approval for every sensitive write.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans antialiased">{children}</body>
    </html>
  );
}
