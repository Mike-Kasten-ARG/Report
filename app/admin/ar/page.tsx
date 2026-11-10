import type { Metadata } from "next";
import { Suspense } from "react";
import AskMikeAdminLoading from "../../components/admin/AskMikeAdminLoading";
import McubedArWorkspace from "../../components/admin/McubedArWorkspace";
import { requireMcubedArAdminPage } from "../../lib/mcubedAr";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accounts Receivable · Ask Mike Admin",
  description: "Internal M Cubed accounts receivable — bank, payables, invoices, and templates.",
};

/**
 * PR C (UC7): admin UI only. Layout already awaits requireMcubedArAdminPage;
 * the page repeats it so this route stays gated if the layout is ever skipped.
 */
export default async function AdminArPage() {
  await requireMcubedArAdminPage();
  return (
    <Suspense fallback={<AskMikeAdminLoading label="Loading accounts receivable" />}>
      <McubedArWorkspace />
    </Suspense>
  );
}
