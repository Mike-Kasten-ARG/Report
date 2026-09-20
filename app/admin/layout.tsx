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
    <div className="mx-auto w-full max-w-5xl">
      <AskMikeAdminChrome />
      {children}
    </div>
  );
}
