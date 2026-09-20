import {
  CRM_STALE_DAYS_PARAM,
  CRM_STALE_PARAM,
  DEFAULT_STALE_DAYS,
  staleFilterHint,
} from "../../lib/crm/stalePipeline";
import { crmOpportunitiesDashHref, crmOpportunitiesHref } from "../../lib/crm/opportunityRoutes";

export default function StalePipelineFilter({
  q,
  owner,
  staleOnly,
  staleDays,
  staleCount,
  dash,
}: {
  q?: string;
  owner?: string;
  staleOnly: boolean;
  staleDays: number;
  staleCount: number;
  dash?: boolean;
}) {
  const days = staleDays || DEFAULT_STALE_DAYS;
  const allHref = dash
    ? crmOpportunitiesDashHref({ staleDays: days, owner: owner })
    : crmOpportunitiesHref({ q: q, staleDays: days, owner: owner });
  const staleHref = dash
    ? crmOpportunitiesDashHref({ stale: true, staleDays: days, owner: owner })
    : crmOpportunitiesHref({ q: q, stale: true, staleDays: days, owner: owner });
  const action = dash ? crmOpportunitiesDashHref({ owner: owner }) : crmOpportunitiesHref({ owner: owner });

  return (
    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Stale pipeline filter">
        <a
          href={allHref}
          className={
            "rounded-full border px-3 py-1 text-xs font-medium " +
            (!staleOnly
              ? "border-m-accent/60 bg-m-accent/15 text-white"
              : "border-m-border text-m-text-muted hover:border-white/30 hover:text-white")
          }
        >
          All open
        </a>
        <a
          href={staleHref}
          className={
            "rounded-full border px-3 py-1 text-xs font-medium " +
            (staleOnly
              ? "border-red-500/60 bg-red-500/15 text-red-100"
              : "border-m-border text-m-text-muted hover:border-red-400/40 hover:text-red-200")
          }
          data-testid="opp-stale-filter"
        >
          Stale only
          <span className="ml-1 tabular-nums">{staleCount}</span>
        </a>
      </div>
      <form action={action} method="get" className="flex flex-wrap items-end gap-2">
        {q && !dash ? <input type="hidden" name="q" value={q} /> : null}
        {owner ? <input type="hidden" name="owner" value={owner} /> : null}
        {staleOnly ? <input type="hidden" name={CRM_STALE_PARAM} value="1" /> : null}
        <div>
          <label htmlFor="crm-stale-days" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
            Idle days
          </label>
          <input
            id="crm-stale-days"
            name={CRM_STALE_DAYS_PARAM}
            type="number"
            min={1}
            max={365}
            defaultValue={days}
            className="ui-input h-9 w-24 min-h-9 py-1"
          />
        </div>
        <button type="submit" className="ui-btn px-3">
          Apply
        </button>
      </form>
      <p className="w-full text-xs text-m-text-muted">{staleFilterHint(days)}</p>
    </div>
  );
}
