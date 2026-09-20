import CrmOwnerFilterChips from "../../components/crm/CrmOwnerFilterChips";
import type { CrmBookScope } from "../../lib/auth/crmAcl";
import {
  CRM_OPPORTUNITIES_HREF,
  CRM_OPPORTUNITIES_SEARCH_PARAM,
  CRM_OWNER_PARAM,
  CRM_STALE_DAYS_PARAM,
  CRM_STALE_PARAM,
  crmOpportunitiesHref,
} from "../../lib/crm/opportunityRoutes";
import { DEFAULT_STALE_DAYS } from "../../lib/crm/stalePipeline";

export default function OpportunitySearchForm({
  q,
  staleOnly,
  staleDays,
  owner,
  scope,
}: {
  q: string;
  staleOnly?: boolean;
  staleDays?: number;
  owner?: string;
  scope?: CrmBookScope | null;
}) {
  const days = staleDays || DEFAULT_STALE_DAYS;
  const selected = owner || "";
  return (
    <>
    <form action={CRM_OPPORTUNITIES_HREF} method="get" className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
      {staleOnly ? <input type="hidden" name={CRM_STALE_PARAM} value="1" /> : null}
      {days !== DEFAULT_STALE_DAYS ? <input type="hidden" name={CRM_STALE_DAYS_PARAM} value={String(days)} /> : null}
      {selected ? <input type="hidden" name={CRM_OWNER_PARAM} value={selected} /> : null}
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
        {q || selected ? (
          <a href={crmOpportunitiesHref({ stale: staleOnly, staleDays: days })} className="ui-btn px-4">
            Clear
          </a>
        ) : null}
      </div>
    </form>
    <CrmOwnerFilterChips
      scope={scope}
      owner={selected}
      hrefFor={function (chip) {
        return crmOpportunitiesHref({ q: q, stale: staleOnly, staleDays: days, owner: chip.key });
      }}
    />
    </>
  );
}
