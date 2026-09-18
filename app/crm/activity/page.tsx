import type { Metadata } from "next";
import Link from "next/link";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import { CRM_TODAY_HREF } from "../../lib/crm/nav";
import CrmActivityClient from "./CrmActivityClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Activity · Ask Mike CRM",
  description: "CRM notes and last-touch on accounts and contacts.",
};

function firstParam(value?: string | string[]): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw || "").trim();
}

/** Chrome-first: header paints immediately; notes load client-side from public.crm_activities. */
export default function CrmActivityPage({
  searchParams,
}: {
  searchParams: {
    entityType?: string | string[];
    entity_type?: string | string[];
    entityId?: string | string[];
    entity_id?: string | string[];
    id?: string | string[];
    nteCustomerId?: string | string[];
    nte_customer_id?: string | string[];
  };
}) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Activity">
        Notes and last-touch on Accounts and Contacts.{" "}
        <code className="text-white/80">public.crm_activities</code> via{" "}
        <code className="text-white/80">CRM_DATABASE_URL</code>. Chrome paints immediately — no
        full-book load on open. On the phone, use{" "}
        <Link href={CRM_TODAY_HREF} className="text-m-accent hover:underline">
          Today
        </Link>{" "}
        for today’s calls.
      </CrmPageHeader>
      <div className="mt-6">
        <CrmActivityClient
          initialEntityType={firstParam(searchParams.entityType) || firstParam(searchParams.entity_type)}
          initialEntityId={
            firstParam(searchParams.entityId) || firstParam(searchParams.entity_id) || firstParam(searchParams.id)
          }
          initialNteCustomerId={firstParam(searchParams.nteCustomerId) || firstParam(searchParams.nte_customer_id)}
        />
      </div>
    </div>
  );
}
