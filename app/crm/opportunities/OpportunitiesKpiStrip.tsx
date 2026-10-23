import type { ReactNode } from "react";
import { formatCrmMoney } from "../../lib/crm/opportunityModel";
import type { OpenOpportunitiesDash } from "../../lib/crm/opportunitiesDash";
import { formatPct } from "../../lib/crm/opportunitiesDash";
import { displayCrmOwner } from "../../lib/crm/ownerFilters";
import { WON_THIS_MONTH_BY_AUDIT } from "../../lib/crm/wonDate";

function Card({
  title,
  value,
  subtitle,
  children,
}: {
  title: string;
  value?: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="group block rounded-xl border border-m-border bg-m-card p-4 transition-colors hover:border-m-accent/50 sm:p-5">
      <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-m-text-muted">{title}</p>
      {value ? <p className="break-words text-xl font-semibold tracking-tight text-white sm:text-2xl">{value}</p> : null}
      {children}
      {subtitle ? <p className="mt-1.5 text-xs leading-relaxed text-m-text-muted">{subtitle}</p> : null}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-m-text-muted">{label}</p>
      <p className="text-lg font-semibold tabular-nums text-white">{value}</p>
    </div>
  );
}

export default function OpportunitiesKpiStrip({ dash }: { dash: OpenOpportunitiesDash }) {
  return (
    <section aria-label="Manager dashboard KPIs" className="mt-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card title="Open by stage" subtitle="Lead and Quote only. Qualified migrated to Quote.">
          <div className="mt-1 grid grid-cols-2 gap-3">
            <MiniStat label="Lead" value={String(dash.openByStage.Lead.count)} />
            <MiniStat label="Quote" value={String(dash.openByStage.Quote.count)} />
          </div>
        </Card>
        <Card
          title="Total open $"
          value={formatCrmMoney(dash.totalOpen.amount)}
          subtitle={dash.totalOpen.count + (dash.totalOpen.count === 1 ? " open opportunity" : " open opportunities")}
        />
        <Card
          title="Weighted pipeline $"
          value={formatCrmMoney(dash.weightedPipeline.amount)}
          subtitle={
            "Default weights Lead " +
            dash.weights.Lead +
            "% / Quote " +
            dash.weights.Quote +
            "%. Row probability used when present."
          }
        />
        <Card
          title="Won / Lost MTD"
          subtitle={WON_THIS_MONTH_BY_AUDIT + " Closed this month (" + dash.month + ")."}
        >
          <div className="mt-1 grid grid-cols-2 gap-3">
            <MiniStat
              label="Won"
              value={dash.wonMtd.count + " · " + formatCrmMoney(dash.wonMtd.amount)}
            />
            <MiniStat
              label="Lost"
              value={dash.lostMtd.count + " · " + formatCrmMoney(dash.lostMtd.amount)}
            />
          </div>
        </Card>
        <Card
          title="Quote / leads"
          value={formatPct(dash.conversion.quoteOfLeadsPct)}
          subtitle={
            dash.conversion.quoteReached +
            " reached Quote or Won ÷ " +
            dash.conversion.leads +
            " leads (all opportunities)."
          }
        />
        <Card
          title="Won / leads"
          value={formatPct(dash.conversion.wonOfLeadsPct)}
          subtitle={dash.conversion.won + " closed won ÷ " + dash.conversion.leads + " leads (all opportunities)."}
        />
        <Card title="Open aging" subtitle="Expected close date, else age from created date.">
          <div className="mt-2 flex flex-wrap gap-2">
            {dash.aging.map(function (bucket) {
              return (
                <div key={bucket.id} className="min-w-[4.5rem] rounded-md bg-m-dark/70 px-2 py-1">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-m-text-muted">{bucket.label}</p>
                  <p className="text-sm font-semibold tabular-nums text-white">{bucket.count}</p>
                  <p className="text-[11px] text-m-text-muted">{formatCrmMoney(bucket.amount)}</p>
                </div>
              );
            })}
          </div>
        </Card>
        <Card title="Open by owner" subtitle="Owner on open Lead / Quote rows.">
          {dash.byOwner.length ? (
            <div className="mt-2 space-y-1.5">
              {dash.byOwner.slice(0, 6).map(function (row) {
                return (
                  <div key={row.owner} className="flex items-baseline justify-between gap-3 text-sm">
                    <p className="truncate text-white">{displayCrmOwner(row.owner)}</p>
                    <p className="shrink-0 tabular-nums text-m-text-muted">
                      {row.count} · {formatCrmMoney(row.amount)}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-2 text-sm text-m-text-muted">No open owners yet.</p>
          )}
        </Card>
      </div>
    </section>
  );
}
