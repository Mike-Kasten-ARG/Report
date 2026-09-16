import { CRM_OPPORTUNITIES_HREF, CRM_OPPORTUNITIES_SEARCH_PARAM } from "../../lib/crm/opportunityRoutes";

export default function OpportunitySearchForm({ q }: { q: string }) {
  return (
    <form action={CRM_OPPORTUNITIES_HREF} method="get" className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1">
        <label htmlFor="crm-opp-q" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
          Search
        </label>
        <input
          id="crm-opp-q"
          name={CRM_OPPORTUNITIES_SEARCH_PARAM}
          type="search"
          defaultValue={q}
          placeholder="Name, account, or owner"
          className="ui-input"
        />
      </div>
      <div className="flex gap-2">
        <button type="submit" className="ui-btn-primary px-4">
          Search
        </button>
        {q ? (
          <a href={CRM_OPPORTUNITIES_HREF} className="ui-btn px-4">
            Clear
          </a>
        ) : null}
      </div>
    </form>
  );
}
