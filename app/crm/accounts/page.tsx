import type { Metadata } from "next";
import CrmPageHeader from "../../components/crm/CrmPageHeader";
import CrmPickOneCompany from "../../components/crm/CrmPickOneCompany";
import { crmPageCombinedDenied, resolveCrmPageContext } from "../../lib/crm/accountsAuth";
import { searchQueryFromParams } from "../../lib/crm/accountsRoutes";
import { ownerFilterFromParams } from "../../lib/crm/ownerFilters";
import { prospectIdFromParams } from "../../lib/crm/prospectRoutes";
import AccountsListClient from "./AccountsListClient";
import AccountsProspectsPanel from "./AccountsProspectsPanel";
import AccountsSearchForm from "./AccountsSearchForm";
import CrmAccountsFrame from "./CrmAccountsFrame";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accounts · Ask Mike CRM",
  description: "CRM accounts and Create Prospect.",
};

export default async function CrmAccountsPage({
  searchParams,
}: {
  searchParams: { q?: string | string[]; prospect?: string | string[]; owner?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  const owner = ownerFilterFromParams(searchParams);
  const prospectId = prospectIdFromParams(searchParams);
  if (await crmPageCombinedDenied()) {
    return <CrmPickOneCompany title="Accounts" />;
  }
  const ctx = await resolveCrmPageContext();
  return (
    <CrmAccountsFrame>
      <CrmPageHeader title="Accounts">
        Search by name or account number. <strong>Near me</strong> uses the browser location and ship-to
        (else bill-to) ZIP to put the closest account first. Use <strong>+ Create</strong> for a prospect
        that is not an account yet.
      </CrmPageHeader>
      <AccountsProspectsPanel initialProspectId={prospectId} />
      <AccountsSearchForm q={q} owner={owner} scope={ctx.scope} />
      <AccountsListClient q={q} owner={owner} />
    </CrmAccountsFrame>
  );
}
