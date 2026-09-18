import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmContactsClient from "./CrmContactsClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contacts · Ask Mike CRM",
  description: "CRM contacts from public.nte_contacts.",
};

function firstParam(value?: string | string[]): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw || "").trim();
}

export default function CrmContactsPage({
  searchParams,
}: {
  searchParams: {
    id?: string | string[];
    party_type?: string | string[];
    partyType?: string | string[];
    contactType?: string | string[];
    contact_type?: string | string[];
    name?: string | string[];
    email?: string | string[];
    nteCustomerId?: string | string[];
    nte_customer_id?: string | string[];
  };
}) {
  const nteCustomerId =
    firstParam(searchParams.nteCustomerId) || firstParam(searchParams.nte_customer_id);
  const contactId = firstParam(searchParams.id);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <CrmPageHeader title="Contacts">
        <code className="text-white/80">public.nte_contacts</code> via{" "}
        <code className="text-white/80">CRM_DATABASE_URL</code>. <strong>Near me</strong> sorts by contact
        addr/city/state/zip, else the linked account ship-to.
      </CrmPageHeader>
      <div className="mt-6">
        <CrmContactsClient
          key={(nteCustomerId || "all") + "|" + contactId}
          initialId={contactId}
          initialPartyType={firstParam(searchParams.party_type) || firstParam(searchParams.partyType)}
          initialContactType={firstParam(searchParams.contactType) || firstParam(searchParams.contact_type)}
          initialName={firstParam(searchParams.name)}
          initialEmail={firstParam(searchParams.email)}
          initialNteCustomerId={nteCustomerId}
        />
      </div>
    </div>
  );
}
