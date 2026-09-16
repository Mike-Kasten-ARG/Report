import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmAuditClient from "./CrmAuditClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Audit · MCubed CRM",
  description: "CRM create log: opportunities, quotes, contacts, and similar events.",
};

/** Chrome-first: header paints immediately; rows load from /api/crm/audit. */
export default function CrmAuditPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Audit">
        Tenant-facing log of CRM creates — opportunities, quotes, contacts, and activity notes. Reads{" "}
        <code className="text-white/80">public.crm_audit_events</code> on{" "}
        <code className="text-white/80">CRM_DATABASE_URL</code> (Hermes). Distinct from Activity notes.
      </CrmPageHeader>
      <div className="mt-6">
        <CrmAuditClient />
      </div>
    </div>
  );
}
