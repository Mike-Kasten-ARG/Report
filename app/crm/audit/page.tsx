import type { Metadata } from "next";
import Link from "next/link";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmPickOneCompany from "../../components/crm/CrmPickOneCompany";
import { crmPageCombinedDenied } from "../../lib/crm/accountsAuth";
import { CRM_ACTIVITY_HREF } from "../../lib/crm/nav";
import CrmAuditClient from "./CrmAuditClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Audit · Ask Mike CRM",
  description: "Who added what, and when — prospects, contacts, opportunities, quotes, and closed won or lost.",
};

/** Chrome-first: header paints immediately; rows load from /api/crm/audit. */
export default async function CrmAuditPage() {
  if (await crmPageCombinedDenied()) {
    return <CrmPickOneCompany title="Audit" />;
  }
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Audit">
        Who added what, and when — prospects, contacts, opportunities, quotes, and closed won or
        lost. Notes stay on{" "}
        <Link href={CRM_ACTIVITY_HREF} className="text-m-accent hover:underline underline-offset-2">
          Activity
        </Link>
        .
      </CrmPageHeader>
      <div className="mt-6">
        <CrmAuditClient />
      </div>
    </div>
  );
}
