import { CRM_ACCOUNTS_HREF, CRM_ACCOUNTS_SEARCH_PARAM } from "../../lib/crm/accountsRoutes";

export default function AccountsSearchForm({ q }: { q: string }) {
  return (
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
      <div className="flex gap-2">
        <button type="submit" className="ui-btn-primary px-4">
          Search
        </button>
        {q ? (
          <a href={CRM_ACCOUNTS_HREF} className="ui-btn px-4">
            Clear
          </a>
        ) : null}
      </div>
    </form>
  );
}
