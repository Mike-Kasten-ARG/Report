"use client";

import { countSoftAccounts } from "../../lib/crm/opportunityVariance";
import { useOpportunityVarianceMap } from "../../components/crm/OpportunityVarianceScope";

export default function OpportunitiesSoftnessBar() {
  const variance = useOpportunityVarianceMap();
  const rows = Object.keys(variance.byId).map(function (id) {
    return variance.byId[id];
  });
  const counts = countSoftAccounts(rows);
  const kind = variance.currentKind;

  return (
    <section
      className="mt-4 rounded-xl border border-m-border bg-m-card px-4 py-3"
      aria-label="Account softness"
      data-testid="opp-softness-bar"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-m-text-muted">Account softness</p>
          {variance.loading && !rows.length ? (
            <p className="mt-1 text-sm text-white/80">Loading YTD vs last year…</p>
          ) : (
            <p className="mt-1 text-sm text-white">
              {counts.soft ? (
                <span className="text-red-300">{counts.soft} soft</span>
              ) : (
                <span>No open accounts are soft</span>
              )}
              <span className="text-m-text-muted">
                {" · "}
                {counts.up} up · {counts.flat} flat
                {counts.unlinked ? " · " + counts.unlinked + " without invoice link" : ""}
              </span>
            </p>
          )}
        </div>
        <p className="text-[11px] text-m-text-muted">
          {kind} vs prior-year {kind} sales $ on the account — not pipeline $.
        </p>
      </div>
    </section>
  );
}
