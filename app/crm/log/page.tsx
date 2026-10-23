import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmPickOneCompany from "../../components/crm/CrmPickOneCompany";
import CrmMobileQuickLog from "../../components/crm/CrmMobileQuickLog";
import { crmPageCombinedDenied } from "../../lib/crm/accountsAuth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Quick log · Ask Mike CRM",
  description: "Log a CRM call, email, or note in under 10 seconds.",
};

function firstParam(value?: string | string[]): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw || "").trim();
}

/**
 * Mobile quick-log route. Coder 5 can also import CrmMobileQuickLog into Today.
 * Chrome-first: no server list of crm_activities.
 */
export default async function CrmQuickLogPage({
  searchParams,
}: {
  searchParams: {
    entityType?: string | string[];
    entity_type?: string | string[];
    entityId?: string | string[];
    entity_id?: string | string[];
    id?: string | string[];
    entityName?: string | string[];
    entity_name?: string | string[];
    nteCustomerId?: string | string[];
    nte_customer_id?: string | string[];
    noteType?: string | string[];
    note_type?: string | string[];
    type?: string | string[];
  };
}) {
  if (await crmPageCombinedDenied()) {
    return <CrmPickOneCompany title="Quick log" />;
  }
  return (
    <div className="mx-auto w-full max-w-md px-4 py-5">
      <CrmPageHeader title="Quick log">
        Call, email, or note in under 10 seconds. Pick who you just talked to and save.
      </CrmPageHeader>
      <CrmMobileQuickLog
        entityType={firstParam(searchParams.entityType) || firstParam(searchParams.entity_type)}
        entityId={
          firstParam(searchParams.entityId) || firstParam(searchParams.entity_id) || firstParam(searchParams.id)
        }
        entityName={firstParam(searchParams.entityName) || firstParam(searchParams.entity_name)}
        nteCustomerId={firstParam(searchParams.nteCustomerId) || firstParam(searchParams.nte_customer_id)}
        noteType={
          firstParam(searchParams.noteType) || firstParam(searchParams.note_type) || firstParam(searchParams.type)
        }
      />
    </div>
  );
}
