import Link from "next/link";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import type { OpenOpportunitiesDash } from "../../lib/crm/opportunitiesDash";
import { formatPct } from "../../lib/crm/opportunitiesDash";
import { crmOpportunitiesHref } from "../../lib/crm/opportunityRoutes";

export default function OpportunitiesManagerPanels({
  dash,
  staleCount,
  staleDays,
}: {
  dash: OpenOpportunitiesDash;
  staleCount: number;
  staleDays: number;
}) {
  return (
    <div className="mt-8 space-y-8">
      <section aria-label="Rep performance">
        <h2 className="text-lg font-semibold text-white">Rep performance</h2>
        <p className="mt-1 mb-4 text-sm text-m-text-muted">
          Open Lead / Quote dollars by owner. Weighted $ is the same forecast mix as the scorecard (row
          probability, or stage default).
        </p>
        <div className="ui-card overflow-hidden">
          {dash.byOwner.length ? (
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="border-b border-m-border bg-m-dark/40 text-[11px] uppercase tracking-wide text-m-text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Owner</th>
                  <th className="px-4 py-3 font-medium tabular-nums">Open deals</th>
                  <th className="px-4 py-3 font-medium tabular-nums">Open $</th>
                  <th className="px-4 py-3 font-medium tabular-nums">Weighted forecast</th>
                </tr>
              </thead>
              <tbody>
                {dash.byOwner.map(function (row) {
                  return (
                    <tr key={row.owner} className="border-b border-m-border/70 last:border-0">
                      <td className="px-4 py-3 text-white">{row.owner}</td>
                      <td className="px-4 py-3 tabular-nums text-m-text-muted">{row.count}</td>
                      <td className="px-4 py-3 tabular-nums text-white">{formatCrmMoney(row.amount)}</td>
                      <td className="px-4 py-3 tabular-nums text-white">{formatCrmMoney(row.weighted)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="px-4 py-6 text-sm text-m-text-muted">No open owners yet.</p>
          )}
        </div>
      </section>

      <section aria-label="Aging">
        <h2 className="text-lg font-semibold text-white">Aging</h2>
        <p className="mt-1 mb-4 text-sm text-m-text-muted">
          Close-date aging on open deals (created date when close is missing). Stale is last logged call /
          email / note — not this table.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {dash.aging.map(function (bucket) {
            return (
              <div key={bucket.id} className="rounded-xl border border-m-border bg-m-card p-4">
                <p className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">{bucket.label}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-white">{bucket.count}</p>
                <p className="mt-0.5 text-xs text-m-text-muted">{formatCrmMoney(bucket.amount)}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-label="Forecast">
        <h2 className="text-lg font-semibold text-white">Forecast</h2>
        <p className="mt-1 mb-4 text-sm text-m-text-muted">
          Booked CRM weights, not Predict slip. Default Lead {dash.weights.Lead}% / Quote {dash.weights.Quote}%.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-m-border bg-m-card p-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Weighted pipeline</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-white">
              {formatCrmMoney(dash.weightedPipeline.amount)}
            </p>
            <p className="mt-1.5 text-xs text-m-text-muted">
              {dash.weightedPipeline.usedRowProbability} row probabilities ·{" "}
              {dash.weightedPipeline.usedStageDefault} stage defaults
            </p>
          </div>
          <div className="rounded-xl border border-m-border bg-m-card p-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Won / leads</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-white">
              {formatPct(dash.conversion.wonOfLeadsPct)}
            </p>
            <p className="mt-1.5 text-xs text-m-text-muted">
              {dash.conversion.won} won ÷ {dash.conversion.leads} leads
            </p>
          </div>
          <div className="rounded-xl border border-m-border bg-m-card p-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-m-text-muted">Stale open</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{staleCount}</p>
            <p className="mt-1.5 text-xs text-m-text-muted">
              No call, email, or note in {staleDays} days.{" "}
              <Link href={crmOpportunitiesHref({ stale: true, staleDays: staleDays })} className="text-m-accent hover:underline">
                Work them on Pipeline
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
