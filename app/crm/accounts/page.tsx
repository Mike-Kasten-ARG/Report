import type { Metadata } from "next";
import { UiError } from "../../components/UiStates";
import { listCrmAccounts, type CrmAccount } from "../../lib/crm/accounts";
import { crmAccountsTenantId } from "../../lib/crm/accountsAuth";
import { searchQueryFromParams } from "../../lib/crm/accountsRoutes";
import AccountsSearchForm from "./AccountsSearchForm";
import AccountsTable from "./AccountsTable";
import CrmAccountsFrame from "./CrmAccountsFrame";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accounts · MCubed CRM",
  description: "CRM accounts from public.nte_customer.",
};

export default async function CrmAccountsPage({
  searchParams,
}: {
  searchParams: { q?: string | string[] };
}) {
  const q = searchQueryFromParams(searchParams);
  let accounts: CrmAccount[] = [];
  let error = "";
  try {
    const tenantId = await crmAccountsTenantId();
    accounts = await listCrmAccounts({ tenantId: tenantId, q: q });
  } catch (e: any) {
    error = e && e.message ? String(e.message) : "Failed to load CRM accounts";
  }

  return (
    <CrmAccountsFrame>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed CRM</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Accounts</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-m-text-muted">
        Search <code className="text-white/80">public.nte_customer</code> by name or account number. Detail
        deep-links use <code className="text-white/80">nteCustomerId</code>.
      </p>
      <AccountsSearchForm q={q} />
      {error ? (
        <div className="mt-6">
          <UiError error={error} />
        </div>
      ) : (
        <div className="ui-card mt-6 overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-m-border px-4 py-3">
            <p className="text-sm text-m-text-muted">
              {accounts.length} {accounts.length === 1 ? "account" : "accounts"}
              {q ? " matching “" + q + "”" : ""}
            </p>
          </div>
          <AccountsTable accounts={accounts} q={q} />
        </div>
      )}
    </CrmAccountsFrame>
  );
}
