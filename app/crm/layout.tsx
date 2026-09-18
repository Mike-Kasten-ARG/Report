import type { Metadata } from "next";
import type { ReactNode } from "react";
import CrmAskMikeHost from "../components/CrmAskMikeHost";
import CrmChrome from "../components/CrmChrome";
import { requireMasterPage } from "../lib/auth/requireMasterPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ask Mike CRM",
  description: "Ask Mike CRM accounts, contacts, opportunities, activity, and audit.",
};

/** Shared chrome: master gate + Accounts | Contacts | Opportunities | Activity | Audit nav. */
export default async function CrmLayout({ children }: { children: ReactNode }) {
  await requireMasterPage();
  return (
    <div
      className="flex min-h-dvh flex-col bg-m-dark text-m-text"
      style={{
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <CrmChrome />
      <main className="relative z-0 flex-1">{children}</main>
      <CrmAskMikeHost />
    </div>
  );
}
