import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import { searchQueryFromParams } from "../../lib/crm/prospectRoutes";
import CrmProspectsClient from "./CrmProspectsClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Prospects · MCubed CRM",
  description: "Create and list CRM prospects as Lead-stage opportunities.",
};

/** Chrome-first Prospects: create form + Lead list. Storage Path A = crm_opportunities. */
export default function CrmProspectsPage({
  searchParams,
}: {
  searchParams: { q?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Prospects">
        Capture a contact and company. On save this creates a{" "}
        <code className="text-white/80">stage=Lead</code> row on{" "}
        <code className="text-white/80">public.crm_opportunities</code>. If the company matches an
        existing account, it is linked; otherwise the company stays on the opportunity name and notes.
      </CrmPageHeader>
      <CrmProspectsClient initialQ={q} />
    </div>
  );
}
