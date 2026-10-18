import type { Metadata } from "next";
import { Suspense } from "react";
import AskMikeAdminLoading from "../../components/admin/AskMikeAdminLoading";
import McubedArWorkspace from "../../components/admin/McubedArWorkspace";
import { requireMcubedArAdmin } from "../../lib/mcubedAr/guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accounts Receivable · Ask Mike Admin",
  description: "Internal M Cubed accounts receivable — bank, payables, invoices, and templates.",
};

/**
 * PR C (UC7): admin UI only. Gate is `requireMcubedArAdmin` — stubbed here until
 * Coder 2's PR A lands the real guard at the same path.
 */
export default async function AdminArPage() {
  await requireMcubedArAdmin();
  return (
    <Suspense fallback={<AskMikeAdminLoading label="Loading accounts receivable" />}>
      <McubedArWorkspace />
    </Suspense>
  );
}
