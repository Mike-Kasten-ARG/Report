import type { ReactNode } from "react";
import Link from "next/link";
import { DataTimestamp } from "../DashLoadStates";
import CrmUiError from "./CrmUiError";
import type { CrmCoachingPayload } from "../../lib/crm/coachingModel";
import { formatCoachingMoney, formatCoachingPct } from "../../lib/crm/coachingModel";
import { CRM_TODAY_HREF } from "../../lib/crm/nav";
import { CRM_OPPORTUNITIES_DASH_HREF, CRM_OPPORTUNITIES_HREF } from "../../lib/crm/opportunityRoutes";
import CrmEmptyState from "./CrmEmptyState";
import OpportunityStaleBadge from "./OpportunityStaleBadge";

function Card({
  title,
  value,
  subtitle,
  href,
  tone,
  children,
}: {
  title: string;
  value?: string;
  subtitle?: string;
  href?: string;
  tone?: "primary" | "warn";
  children?: ReactNode;
}) {
  const body = (
    <>
      <p className="text-[11px] font-medium uppercase tracking-wider text-commentary">{title}</p>
      {value ? (
        <p
          className={
            "mt-1.5 break-words font-semibold tracking-tight " +
            (tone === "warn"
              ? "text-xl text-red-200 sm:text-2xl"
              : tone === "primary"
                ? "text-2xl text-kpi-primary sm:text-3xl"
                : "text-xl text-kpi-secondary sm:text-2xl")
          }
        >
          {value}
        </p>
      ) : null}
      {children}
      {subtitle ? <p className="mt-1.5 text-xs leading-relaxed text-commentary">{subtitle}</p> : null}
    </>
  );
  const className =
    "rounded-2xl border border-m-accent/35 bg-m-card/90 p-4 shadow-[0_0_24px_rgba(56,189,248,0.08)] " +
    (href ? "transition-colors hover:border-m-accent hover:bg-m-card" : "");
  if (href) {
    return (
      <Link href={href} className={className}>
        {body}
      </Link>
    );
  }
  return <div className={className}>{body}</div>;
}

export default function CrmCoachingWorkspace({
  data,
  error,
}: {
  data?: CrmCoachingPayload | null;
  error?: string;
}) {
  if (error) {
    return (
      <div className="mt-6">
        <CrmUiError error={error} />
      </div>
    );
  }
  if (!data) return null;
  if (data.empty && data.emptyCopy) {
    return (
      <div className="mt-6">
        <CrmEmptyState
          title={data.emptyCopy.title}
          body={data.emptyCopy.body}
          action={
            <Link href={CRM_OPPORTUNITIES_HREF} className="ui-btn px-4">
              Open pipeline
            </Link>
          }
        />
      </div>
    );
  }

  const stalePreview = data.stale.opportunities.slice(0, 8);
  const overduePreview = data.followUps.items.slice(0, 8);

  return (
    <div className="mt-6 space-y-8">
      <DataTimestamp
        asOf={data.asOf}
        extra="Coaching metrics from CRM opportunities, activities, and Today follow-ups"
      />
      {data.identityNote ? <p className="text-xs text-m-text-muted">{data.identityNote}</p> : null}

      <section aria-label="Conversion">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-white">Conversion</h2>
          <p className="text-xs text-m-text-muted">Lead → Quote → Won on this book. Same funnel as Manager Dashboard.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card
            title="Quote / leads"
            value={formatCoachingPct(data.conversion.quoteOfLeadsPct)}
            subtitle={
              data.conversion.quoteReached +
              " reached Quote or Won ÷ " +
              data.conversion.leads +
              " opportunities."
            }
            href={CRM_OPPORTUNITIES_DASH_HREF}
          />
          <Card
            title="Won / leads"
            value={formatCoachingPct(data.conversion.wonOfLeadsPct)}
            tone="primary"
            subtitle={data.conversion.won + " closed won ÷ " + data.conversion.leads + " opportunities."}
            href={CRM_OPPORTUNITIES_DASH_HREF}
          />
          <Card title="Won / Lost MTD" subtitle={"Closed this month (" + data.month + ")."}>
            <div className="mt-1.5 grid grid-cols-2 gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Won</p>
                <p className="text-lg font-semibold tabular-nums text-white">
                  {data.conversion.wonMtd.count} · {formatCoachingMoney(data.conversion.wonMtd.amount)}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Lost</p>
                <p className="text-lg font-semibold tabular-nums text-white">
                  {data.conversion.lostMtd.count} · {formatCoachingMoney(data.conversion.lostMtd.amount)}
                </p>
              </div>
            </div>
          </Card>
          <Card title="Funnel" subtitle="Open Lead and Quote, plus all-time Won.">
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Lead</p>
                <p className="text-lg font-semibold tabular-nums text-white">{data.conversion.funnel.lead.count}</p>
                <p className="text-[11px] text-m-text-muted">{formatCoachingMoney(data.conversion.funnel.lead.amount)}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Quote</p>
                <p className="text-lg font-semibold tabular-nums text-white">{data.conversion.funnel.quote.count}</p>
                <p className="text-[11px] text-m-text-muted">{formatCoachingMoney(data.conversion.funnel.quote.amount)}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Won</p>
                <p className="text-lg font-semibold tabular-nums text-white">{data.conversion.funnel.won.count}</p>
                <p className="text-[11px] text-m-text-muted">{formatCoachingMoney(data.conversion.funnel.won.amount)}</p>
              </div>
            </div>
          </Card>
        </div>
      </section>

      <section aria-label="Pipeline coverage">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-white">Pipeline coverage</h2>
          <p className="text-xs text-m-text-muted">{data.coverage.note}</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Card
            title="Open pipeline $"
            value={formatCoachingMoney(data.coverage.open.amount)}
            tone="primary"
            subtitle={
              data.coverage.open.count +
              (data.coverage.open.count === 1 ? " open opportunity" : " open opportunities") +
              ". Weighted " +
              formatCoachingMoney(data.coverage.weighted) +
              "."
            }
            href={CRM_OPPORTUNITIES_DASH_HREF}
          />
          <Card title="Open $ by stage" subtitle="Lead and Quote only.">
            <div className="mt-1.5 grid grid-cols-2 gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Lead</p>
                <p className="text-lg font-semibold tabular-nums text-white">
                  {data.coverage.byStage.Lead.count} · {formatCoachingMoney(data.coverage.byStage.Lead.amount)}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-m-text-muted">Quote</p>
                <p className="text-lg font-semibold tabular-nums text-white">
                  {data.coverage.byStage.Quote.count} · {formatCoachingMoney(data.coverage.byStage.Quote.amount)}
                </p>
              </div>
            </div>
          </Card>
          <Card title="Open $ by owner" subtitle="Inform owner codes on this book.">
            {data.coverage.byOwner.length ? (
              <div className="mt-2 space-y-1.5">
                {data.coverage.byOwner.slice(0, 6).map(function (row) {
                  return (
                    <div key={row.owner} className="flex items-baseline justify-between gap-3 text-sm">
                      <p className="truncate text-white">{row.owner}</p>
                      <p className="shrink-0 tabular-nums text-m-text-muted">
                        {row.count} · {formatCoachingMoney(row.amount)}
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

      <section aria-label="Follow-up compliance">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-white">Follow-up compliance</h2>
          <p className="text-xs text-m-text-muted">
            On-time is due today or upcoming. Overdue is past due. Same Today buckets, {data.timezone.replace(/_/g, " ")}.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card
            title="Compliance"
            value={formatCoachingPct(data.followUps.compliancePct)}
            tone="primary"
            subtitle={data.followUps.onTime + " on-time ÷ " + data.followUps.total + " follow-ups with a due date."}
            href={CRM_TODAY_HREF}
          />
          <Card
            title="Overdue"
            value={String(data.followUps.overdue)}
            tone={data.followUps.overdue ? "warn" : undefined}
            subtitle="Past the due day on Today or a next-action date."
            href={CRM_TODAY_HREF + "?due=overdue"}
          />
          <Card title="Due today" value={String(data.followUps.dueToday)} subtitle="Still on the day they are due." href={CRM_TODAY_HREF} />
          <Card
            title="Upcoming"
            value={String(data.followUps.upcoming)}
            subtitle="Scheduled after today — counts as on-time."
            href={CRM_TODAY_HREF}
          />
        </div>
        {overduePreview.length ? (
          <ul className="mt-4 space-y-2">
            {overduePreview.map(function (row) {
              return (
                <li key={row.id}>
                  <Link
                    href={row.href || CRM_TODAY_HREF}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/[0.06] px-3 py-2.5 hover:border-red-400/60"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-white">{row.name || row.label}</span>
                      <span className="mt-0.5 block text-xs text-m-text-muted">
                        {row.label}
                        {row.owner ? " · " + row.owner : ""}
                        {row.body ? " — " + row.body : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-red-200">Overdue</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      <section aria-label="Stale opportunities">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-white">Stale opportunities</h2>
          <p className="text-xs text-m-text-muted">
            Idle {data.stale.days} days with no call, email, or note — or a next-action date that already passed.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card
            title="Needs attention"
            value={String(data.stale.needsAttentionCount)}
            tone={data.stale.needsAttentionCount ? "warn" : undefined}
            subtitle="Open deals that are idle or past next action."
            href={CRM_OPPORTUNITIES_HREF + "?stale=1"}
          />
          <Card title="Idle" value={String(data.stale.idleCount)} subtitle={"No logged activity in " + data.stale.days + " days."} />
          <Card title="Past next action" value={String(data.stale.pastNextActionCount)} subtitle="next_action_due is before today." />
        </div>
        {stalePreview.length ? (
          <div className="ui-card mt-4 overflow-hidden">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-m-dark/50 text-[11px] uppercase tracking-wide text-m-text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Opportunity</th>
                  <th className="px-3 py-2 font-medium">Owner</th>
                  <th className="px-3 py-2 font-medium">Stage</th>
                  <th className="px-3 py-2 font-medium text-right">Amount</th>
                  <th className="px-3 py-2 font-medium">Flag</th>
                </tr>
              </thead>
              <tbody>
                {stalePreview.map(function (row) {
                  return (
                    <tr key={row.id} className="border-t border-m-border">
                      <td className="px-3 py-2.5">
                        <Link href={row.href} className="font-medium text-white hover:text-m-accent">
                          {row.name || "Opportunity"}
                        </Link>
                        {row.accountName ? (
                          <p className="text-xs text-m-text-muted">{row.accountName}</p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-m-text-muted">{row.owner}</td>
                      <td className="px-3 py-2.5 text-m-text-muted">{row.stage}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-white">{formatCoachingMoney(row.amount)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <OpportunityStaleBadge
                            mark={
                              row.stale
                                ? {
                                    stale: true,
                                    lastActivityAt: row.lastActivityAt,
                                    lastActivitySource: "activity",
                                    idleDays: row.idleDays,
                                    staleDays: data.stale.days,
                                  }
                                : null
                            }
                          />
                          {row.pastNextAction ? (
                            <span className="inline-flex items-center rounded-full border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-100">
                              Past next action
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-m-text-muted">No open opportunities are idle or past next action.</p>
        )}
      </section>

      <section aria-label="Performance by salesperson">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-white">Performance by salesperson</h2>
          <p className="text-xs text-m-text-muted">
            Ranked by won $ this month, then open pipeline. Win rate is closed won ÷ closed won+lost.
            Split identity rows (same user, or seeded yb / CT / H on Y&amp;B) roll up to one rep.
          </p>
        </div>
        {data.salespeople.length ? (
          <>
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {data.salespeople.slice(0, 3).map(function (row, index) {
                return (
                  <div
                    key={row.owner + row.username}
                    className="rounded-2xl border border-m-accent/35 bg-m-card/90 p-4 shadow-[0_0_24px_rgba(56,189,248,0.08)]"
                  >
                    <p className="text-[11px] font-medium uppercase tracking-wider text-commentary">
                      {index === 0 ? "Top closer" : "Team"}
                    </p>
                    <p className="mt-1.5 text-lg font-semibold text-white">{row.username}</p>
                    <p className="text-xs uppercase tracking-wide text-m-text-muted">
                      {row.slsman.length ? row.slsman.join(" · ") : row.owner}
                    </p>
                    <p className="mt-3 text-2xl font-semibold tabular-nums text-kpi-primary">
                      {formatCoachingMoney(row.wonMtdAmount)}
                    </p>
                    <p className="mt-1 text-xs text-commentary">
                      Won MTD · open {formatCoachingMoney(row.openAmount)} · win rate {formatCoachingPct(row.winRatePct)}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="ui-card overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-m-dark/50 text-[11px] uppercase tracking-wide text-m-text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Salesperson</th>
                    <th className="px-3 py-2 font-medium text-right">Open $</th>
                    <th className="px-3 py-2 font-medium text-right">Won MTD</th>
                    <th className="px-3 py-2 font-medium text-right">Win rate</th>
                    <th className="px-3 py-2 font-medium text-right">Stale</th>
                    <th className="px-3 py-2 font-medium text-right">Overdue</th>
                    <th className="px-3 py-2 font-medium text-right">Follow-up</th>
                  </tr>
                </thead>
                <tbody>
                  {data.salespeople.map(function (row) {
                    return (
                      <tr key={row.owner + ":" + row.username} className="border-t border-m-border">
                        <td className="px-3 py-2.5">
                          <p className="font-medium text-white">{row.username}</p>
                          <p className="text-xs uppercase tracking-wide text-m-text-muted">
                            {row.slsman.length ? row.slsman.join(" · ") : row.owner}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-white">
                          {formatCoachingMoney(row.openAmount)}
                          <span className="block text-xs text-m-text-muted">{row.openCount} open</span>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-white">
                          {formatCoachingMoney(row.wonMtdAmount)}
                          <span className="block text-xs text-m-text-muted">{row.wonMtdCount} won</span>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-white">{formatCoachingPct(row.winRatePct)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-white">{row.staleCount}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-white">{row.overdueFollowUps}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-white">
                          {formatCoachingPct(row.followUpCompliancePct)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-sm text-m-text-muted">No salesperson rows on this book yet.</p>
        )}
      </section>
    </div>
  );
}
