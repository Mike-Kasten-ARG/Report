import CrmOwnerFilterChips from "../../components/crm/CrmOwnerFilterChips";
import type { CrmBookScope } from "../../lib/auth/crmAcl";
import { crmAccountsHref, CRM_ACCOUNTS_HREF, CRM_ACCOUNTS_SEARCH_PARAM } from "../../lib/crm/accountsRoutes";
import { CRM_OWNER_PARAM } from "../../lib/crm/ownerFilters";

export default function AccountsSearchForm({
  q,
  owner,
  scope,
}: {
  q: string;
  owner?: string;
  scope?: CrmBookScope | null;
}) {
  const selected = owner || "";
  return (
    <>
      <form action={CRM_ACCOUNTS_HREF} method="get" className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor="crm-account-q" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
            Search
          </label>
          <input
            id="crm-account-q"
            name={CRM_ACCOUNTS_SEARCH_PARAM}
            type="search"
            defaultValue={q}
            placeholder="Name or account number"
            className="ui-input"
          />
        </div>
        {selected ? <input type="hidden" name={CRM_OWNER_PARAM} value={selected} /> : null}
        <div className="flex gap-2">
          <button type="submit" className="ui-btn-primary px-4">
            Search
          </button>
          {q || selected ? (
            <a href={CRM_ACCOUNTS_HREF} className="ui-btn px-4">
              Clear
            </a>
          ) : null}
        </div>
      </form>
      <CrmOwnerFilterChips
        scope={scope}
        owner={selected}
        hrefFor={function (chip) {
          return crmAccountsHref({ q: q, owner: chip.key });
        }}
      />
    </>
  );
}
