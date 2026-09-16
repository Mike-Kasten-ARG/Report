import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import { searchQueryFromParams } from "../../lib/crm/accountsRoutes";
import AccountsListClient from "./AccountsListClient";
import AccountsSearchForm from "./AccountsSearchForm";
import CrmAccountsFrame from "./CrmAccountsFrame";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accounts · MCubed CRM",
  description: "CRM accounts from public.nte_customer.",
};

export default function CrmAccountsPage({
  searchParams,
}: {
  searchParams: { q?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  return (
    <CrmAccountsFrame>
      <CrmPageHeader title="Accounts">
        Search <code className="text-white/80">public.nte_customer</code> by name or account number. Detail
        deep-links use <code className="text-white/80">nteCustomerId</code>.
      </CrmPageHeader>
      <AccountsSearchForm q={q} />
      <AccountsListClient q={q} />
    </CrmAccountsFrame>
  );
}
