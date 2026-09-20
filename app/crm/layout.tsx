import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";
import CrmAskMikeHost from "../components/CrmAskMikeHost";
import CrmMeetingPrepHost from "../components/crm/CrmMeetingPrepHost";
import CrmChrome from "../components/CrmChrome";
import CrmBookModeBadge, { CrmBookModeBadgeFallback } from "../components/crm/CrmBookModeBadge";
import { requireProductPage } from "../lib/auth/requireProductPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ask Mike CRM",
  description: "Ask Mike CRM home, accounts, contacts, pipeline, manager dashboard, activity, today follow-ups, and audit.",
};

/** Shared chrome: tenant CRM product gate + Home | Accounts | Contacts | Pipeline | Manager Dashboard | Activity | Today | Audit nav. */
export default async function CrmLayout({ children }: { children: ReactNode }) {
  await requireProductPage("crm");
  return (
    <div
      className="flex min-h-dvh flex-col bg-m-dark text-m-text"
      style={{
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <CrmChrome
        bookModeBadge={
          <Suspense fallback={<CrmBookModeBadgeFallback />}>
            <CrmBookModeBadge />
          </Suspense>
        }
      />
      <main className="relative z-0 min-w-0 flex-1 overflow-x-hidden">{children}</main>
      <CrmAskMikeHost />
      <CrmMeetingPrepHost />
    </div>
  );
}
