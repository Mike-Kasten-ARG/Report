import type { Metadata } from "next";
import ProductSwitcher from "../../components/ProductSwitcher";
import CrmContactsClient from "./CrmContactsClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contacts · MCubed CRM",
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
  return (
    <div
      className="relative flex min-h-dvh flex-col bg-m-dark text-m-text"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      }}
    >
      <header className="relative z-20 shrink-0 px-4 py-4 sm:px-6">
        <ProductSwitcher variant="stacked" />
      </header>
      <main className="relative z-0 mx-auto w-full max-w-6xl flex-1 px-4 pb-16 sm:px-6">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed CRM</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Contacts</h1>
        <p className="mt-2 max-w-2xl text-sm text-m-text-muted">
          <code className="text-white/80">public.nte_contacts</code> via{" "}
          <code className="text-white/80">CRM_DATABASE_URL</code>
        </p>
        <div className="mt-6">
          <CrmContactsClient
            initialId={firstParam(searchParams.id)}
            initialPartyType={firstParam(searchParams.party_type) || firstParam(searchParams.partyType)}
            initialContactType={firstParam(searchParams.contactType) || firstParam(searchParams.contact_type)}
            initialName={firstParam(searchParams.name)}
            initialEmail={firstParam(searchParams.email)}
            initialNteCustomerId={
              firstParam(searchParams.nteCustomerId) || firstParam(searchParams.nte_customer_id)
            }
          />
        </div>
      </main>
    </div>
  );
}
