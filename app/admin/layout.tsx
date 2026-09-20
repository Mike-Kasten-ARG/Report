import type { Metadata } from "next";
import type { ReactNode } from "react";
import AskMikeAdminChrome from "../components/admin/AskMikeAdminChrome";
import { requireAskMikeAdminPage } from "../lib/auth/askMikeAdminGate";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ask Mike Admin",
  description: "Master-only Ask Mike Admin workspace.",
};

/** Master-only Ask Mike Admin shell. Sub-pages import helpers from lib/auth/askMikeAdmin. */
export default async function AskMikeAdminLayout({ children }: { children: ReactNode }) {
  await requireAskMikeAdminPage();
  return (
    <div className="relative mx-auto w-full max-w-6xl">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-8 h-40 overflow-hidden">
        <div className="absolute left-6 top-0 h-36 w-36 rounded-full bg-m-accent/15 blur-3xl" />
        <div className="absolute right-10 top-4 h-28 w-28 rounded-full bg-m-accent-2/20 blur-3xl" />
      </div>
      <div className="relative">
        <AskMikeAdminChrome />
        <div className="min-h-[12rem]">{children}</div>
      </div>
    </div>
  );
}
