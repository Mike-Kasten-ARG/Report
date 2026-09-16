"use client";
// @ts-nocheck

import dynamic from "next/dynamic";
import Link from "next/link";
import KPICard from "../components/KPICard";
import MorningBriefSubnav from "../components/MorningBriefSubnav";
import { compactMoney } from "../components/OpenOrderControls";
import { UiError } from "../components/UiStates";
import { fmtPct } from "../lib/glFormat";
import { useBriefLoad } from "../lib/useBriefLoad";
import { useInvoiceQuery } from "../lib/useInvoiceQuery";

const BriefCompareChart = dynamic(function () {
  return import("../components/BriefCompareChart");
}, {
  ssr: false,
  loading: function () {
    return <div className="h-64 rounded-xl border border-m-border bg-m-card animate-pulse mb-8" />;
  },
});

function trendText(pct: number, vs: string) {
  if (pct == null || !Number.isFinite(pct)) return undefined;
  const rounded = Math.round(pct * 1000) / 10;
  return (rounded >= 0 ? "+" : "") + rounded + "% vs " + vs;
}

function gradeChipClass(letter: string) {
  if (letter === "A" || letter === "B+" || letter === "B") return "bg-green-500/20 text-green-300 border-green-500/40";
  if (letter === "C+" || letter === "C") return "bg-yellow-500/20 text-yellow-200 border-yellow-500/40";
  return "bg-red-500/20 text-red-300 border-red-500/40";
}

function healthChipClass(health: string) {
  if (health === "Healthy") return "bg-green-500/20 text-green-300 border-green-500/40";
  if (health === "Mixed") return "bg-yellow-500/20 text-yellow-200 border-yellow-500/40";
  return "bg-red-500/20 text-red-300 border-red-500/40";
}

function severityChipClass(label: string) {
  if (label === "critical") return "bg-red-500/20 text-red-300 border-red-500/40";
  if (label === "high") return "bg-orange-500/20 text-orange-200 border-orange-500/40";
  return "bg-yellow-500/15 text-yellow-200 border-yellow-500/30";
}

function momLabel(mom: any) {
  if (mom == null || !Number.isFinite(Number(mom))) return "MoM n/a";
  const n = Number(mom);
  const sign = n > 0 ? "+" : "";
  const arrow = n >= 0 ? "↑" : "↓";
  return arrow + " " + sign + n.toFixed(1) + " pts vs last month";
}

function KpiLink({ href, children }: { href: string; children: any }) {
  return (
    <Link href={href} className="block h-full cursor-pointer" title="Open matching dashboard">
      {children}
    </Link>
  );
}

function PulseCard() {
  return <div className="h-[5.5rem] rounded-xl border border-m-border bg-m-card animate-pulse" />;
}

function hasOwn(obj: any, key: string) {
  return !!(obj && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] != null);
}

function vsPct(curr: any, prev: any) {
  if (curr == null || prev == null || !Number.isFinite(Number(curr)) || !Number.isFinite(Number(prev))) return undefined;
  const c = Number(curr);
  const p = Number(prev);
  if (!p) return c ? 1 : 0;
  return (c - p) / Math.abs(p);
}

export default function ExecutiveOverviewPage() {
  const query = useInvoiceQuery();
  const { data, loading, filling, error } = useBriefLoad(query.suffix);

  const w = data?.windows || {};
  const hrefs = data?.hrefs || {};
  const exceptions = data?.exceptions || [];
  const gradeLetter = data?.gradeLetter || "—";
  const mom = data?.momDelta;
  const momUp = Number(mom) >= 0;
  const momClass =
    mom == null || !Number.isFinite(Number(mom))
      ? "text-xs text-m-text-muted"
      : "text-sm font-medium " + (momUp ? "text-green-400" : "text-red-400");
  const yesterdaySub = w.yesterday ? "Invoices on " + w.yesterday : "Prior calendar day";
  const thisWeekSub = w.thisWeekStart ? w.thisWeekStart + " → " + w.thisWeekEnd : "This week (Sun–Sat)";
  const lastWeekSub = w.lastWeekStart ? w.lastWeekStart + " → " + w.lastWeekEnd : "Last week (Sun–Sat)";
  const mtdSub = w.mtdStart ? w.mtdStart + " → " + w.mtdEnd : "Month to date";
  const hasPriorSales = hasOwn(data, "lmtd") && hasOwn(data, "lytd");
  const hasWeekSales = hasOwn(data, "thisWeek") && hasOwn(data, "lastWeek");
  const thisWeekVsLastWeekPct =
    data?.thisWeekVsLastWeekPct != null ? data.thisWeekVsLastWeekPct : vsPct(data?.thisWeek, data?.lastWeek);
  const mtdVsLmtdPct = data?.mtdVsLmtdPct != null ? data.mtdVsLmtdPct : vsPct(data?.mtd, data?.lmtd);
  const ytdVsLytdPct = data?.ytdVsLytdPct != null ? data.ytdVsLytdPct : vsPct(data?.ytd, data?.lytd);
  const compare = [
    { name: "MTD", thisSpan: data?.mtd || 0, priorSpan: data?.lmtd || 0 },
    { name: "YTD", thisSpan: data?.ytd || 0, priorSpan: data?.lytd || 0 },
  ];
  const brief = data?.mikeBrief || {};
  const health = brief.health || data?.health || "";
  const drivers = Array.isArray(brief.drivers) ? brief.drivers : [];
  const actions = Array.isArray(brief.actions) ? brief.actions : [];
  const invoiceOverview = hrefs.invoiceOverview || "/invoice-dash/overview";

  const exceptionItems = [];
  for (let i = 0; i < exceptions.length; i++) {
    const row = exceptions[i];
    const severity = String(row.severityLabel || "watch");
    exceptionItems.push(
      <li key={row.id}>
        <Link
          href={row.href || "/executive-overview"}
          className="flex items-start justify-between gap-4 py-3 hover:bg-white/5 -mx-2 px-2 rounded"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={
                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide font-semibold " +
                  severityChipClass(severity)
                }
              >
                {severity}
              </span>
              <p className="text-white text-sm font-medium">{row.title}</p>
            </div>
            {row.metric ? <p className="text-sm text-white/80 mt-1">{row.metric}</p> : null}
            <p className="text-xs text-m-text-muted mt-1">{row.why || row.detail}</p>
          </div>
          <span className="text-[11px] text-m-accent whitespace-nowrap mt-0.5">Open →</span>
        </Link>
      </li>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-1">
        <h1 className="text-2xl font-semibold tracking-tight text-white">☕ Morning Brief</h1>
        <a
          href={"/api/executive-overview/pdf" + query.suffix}
          className="ui-btn-primary"
        >
          Download Brief PDF
        </a>
      </div>
      <MorningBriefSubnav suffix={query.hrefSuffix} />
      <p className="text-sm text-m-text-muted mb-2 leading-relaxed">
        As of {w.asOf || "—"} · AR, AP, and inventory are current positions · sales follow sidebar year / month / salesman / branch
      </p>
      {filling ? (
        <p className="text-[11px] text-m-accent mb-4" role="status">
          Filling LMTD, ops, shorts, and forecasts…
        </p>
      ) : (
        <div className="mb-4" />
      )}

      {error && !data ? <UiError title="" error={error} /> : null}

      <div className="bg-m-card rounded-xl p-6 border border-m-accent/40 mb-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-m-accent font-semibold">Mike Says</p>
            <p className="text-sm text-m-text-muted mt-2 italic">“{data?.question || "How healthy is my company?"}”</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {health ? (
              <span className={"inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold " + healthChipClass(health)}>
                {health}
              </span>
            ) : null}
            <Link
              href={hrefs.salesScorecard || "/executive-scorecards/sales"}
              className={"inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold hover:bg-white/5 " + gradeChipClass(gradeLetter)}
              title={data?.gradeLabel || ""}
            >
              Sales {gradeLetter}
              {data?.gradeScore != null ? " · " + Number(data.gradeScore).toFixed(1) : ""}
            </Link>
            <span className={momClass}>{momLabel(mom)}</span>
          </div>
        </div>
        <p className="text-white text-base leading-relaxed mt-4">
          {brief.headline || data?.mikeSays || "Mike is still looking at the books."}
        </p>
        {drivers.length ? (
          <div className="mt-5">
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">What's driving it</p>
            <ul className="space-y-1.5">
              {drivers.map(function (driver: string, idx: number) {
                return (
                  <li key={idx} className="text-sm text-white/85 pl-4 relative">
                    <span className="absolute left-0 text-m-accent">•</span>
                    {driver}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        {actions.length ? (
          <div className="mt-5">
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">Do this morning</p>
            <ol className="space-y-2">
              {actions.map(function (action: any, idx: number) {
                const label = typeof action === "string" ? action : action.label;
                const href = typeof action === "string" ? "" : action.href;
                return (
                  <li key={idx} className="text-sm text-white/90 flex gap-2">
                    <span className="text-m-text-muted w-4 shrink-0">{idx + 1}.</span>
                    {href ? (
                      <Link href={href} className="hover:text-m-accent">
                        {label}
                      </Link>
                    ) : (
                      <span>{label}</span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
        {data?.mikeSource === "rules" ? (
          <p className="text-[10px] text-m-text-muted mt-3">Rule-based read while Ask Mike credentials are unavailable.</p>
        ) : null}
      </div>

      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-8">
        <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Needs attention</p>
        {!data ? (
          <p className="text-sm text-m-text-muted">{loading ? "Reading the books…" : "Nothing flashing on the exception list."}</p>
        ) : !exceptions.length ? (
          <p className="text-sm text-m-text-muted">Nothing flashing on the exception list.</p>
        ) : (
          <ul className="divide-y divide-m-border">{exceptionItems}</ul>
        )}
      </div>

      {Array.isArray(data?.predictionGroups) && data.predictionGroups.length ? (
        <div className="bg-m-card rounded-lg p-5 border border-m-border mb-8">
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-1">Forecasts — not facts</p>
          <p className="text-xs text-m-text-muted mb-3">
            {data.predictDisclaimer || "Rule-based predictions from the same nightly books. Not mid-day KPI alerts."}
          </p>
          <ul className="divide-y divide-m-border">
            {data.predictionGroups.map(function (group: any) {
              const item = group.items && group.items[0];
              return (
                <li key={group.type} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full border border-m-accent/50 px-2 py-0.5 text-[10px] uppercase tracking-wide font-semibold text-m-accent">
                      Prediction
                    </span>
                    <p className="text-white text-sm font-medium">{group.typeLabel}</p>
                    {item ? (
                      <span className="text-[11px] text-m-text-muted">
                        {item.confidence} · {item.confidencePct}%
                      </span>
                    ) : null}
                  </div>
                  {group.skipped ? (
                    <p className="text-xs text-m-text-muted mt-1">Skipped: {group.skipReason}</p>
                  ) : !item ? (
                    <p className="text-xs text-m-text-muted mt-1">No forecast signal from the current books.</p>
                  ) : (
                    <>
                      <p className="text-sm text-white/85 mt-1">{item.forecast}</p>
                      <p className="text-xs text-m-text-muted mt-1">{(item.drivers || []).slice(0, 2).join(" · ")}</p>
                      {item.href ? (
                        <Link href={item.href} className="text-[11px] text-m-accent mt-1 inline-block">
                          {item.action}
                        </Link>
                      ) : (
                        <p className="text-[11px] text-m-text-muted mt-1">{item.action}</p>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : filling || (loading && !data) ? (
        <div className="bg-m-card rounded-lg p-5 border border-m-border mb-8">
          <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-1">Forecasts — not facts</p>
          <p className="text-sm text-m-text-muted">Loading forecasts…</p>
        </div>
      ) : null}

      <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Position</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {!data ? (
          <>
            <PulseCard />
            <PulseCard />
            <PulseCard />
            <PulseCard />
          </>
        ) : (
          <>
        <KpiLink href={hrefs.arOpen || "/ar-ap-dash/open"}>
          <KPICard
            title="Current AR"
            value={compactMoney(data?.ar || 0)}
            subtitle={
              data?.ar
                ? compactMoney(data.arOverdue || 0) + " overdue (" + fmtPct(data.arOverduePct) + ")"
                : "Open receivables"
            }
          />
        </KpiLink>
        <KpiLink href={hrefs.apOpen || "/ar-ap-dash/ap-open"}>
          <KPICard
            title="Current AP"
            value={compactMoney(data?.ap || 0)}
            subtitle={data?.apOverdue ? compactMoney(data.apOverdue) + " overdue" : "Open payables"}
          />
        </KpiLink>
        <KpiLink href={hrefs.inventoryValue || "/inventory-dash/value"}>
          <KPICard
            title="Inventory value"
            value={compactMoney(data?.inventoryValue || 0)}
            subtitle="On-hand stock value across warehouses"
          />
        </KpiLink>
        <KpiLink href={hrefs.arOpen || "/ar-ap-dash/open"}>
          <KPICard
            title="AR + Inv − AP"
            value={compactMoney(data?.workingCapital || 0)}
            subtitle="Rough working capital from the three ledgers"
          />
        </KpiLink>
          </>
        )}
      </div>

      <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Sales</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-4 mb-8">
        {!data ? (
          <>
            <PulseCard />
            <PulseCard />
            <PulseCard />
            <PulseCard />
            <PulseCard />
            <PulseCard />
            <PulseCard />
          </>
        ) : (
          <>
        <KpiLink href={invoiceOverview}>
          <KPICard title="Yesterday" value={compactMoney(data?.yesterday || 0)} subtitle={yesterdaySub} />
        </KpiLink>
        <KpiLink href={invoiceOverview}>
          <KPICard
            title="This Week's Sales"
            value={compactMoney(data?.thisWeek || 0)}
            trend={hasWeekSales ? trendText(thisWeekVsLastWeekPct, "last week") : undefined}
            trendUp={(thisWeekVsLastWeekPct || 0) >= 0}
            subtitle={thisWeekSub}
          />
        </KpiLink>
        <KpiLink href={invoiceOverview}>
          <KPICard title="Last Week's Sales" value={compactMoney(data?.lastWeek || 0)} subtitle={lastWeekSub} />
        </KpiLink>
        <KpiLink href={invoiceOverview}>
          <KPICard
            title="MTD"
            value={compactMoney(data?.mtd || 0)}
            trend={hasPriorSales ? trendText(mtdVsLmtdPct, "LMTD") : undefined}
            trendUp={(mtdVsLmtdPct || 0) >= 0}
            subtitle={mtdSub}
          />
        </KpiLink>
        <KpiLink href={invoiceOverview}>
          {hasOwn(data, "lmtd") ? (
            <KPICard title="LMTD" value={compactMoney(data?.lmtd || 0)} subtitle={w.lmtdStart ? w.lmtdStart + " → " + w.lmtdEnd : "Last month to date"} />
          ) : (
            <PulseCard />
          )}
        </KpiLink>
        <KpiLink href={invoiceOverview}>
          <KPICard
            title="YTD"
            value={compactMoney(data?.ytd || 0)}
            trend={hasPriorSales ? trendText(ytdVsLytdPct, "LYTD") : undefined}
            trendUp={(ytdVsLytdPct || 0) >= 0}
            subtitle={w.ytdStart ? w.ytdStart + " → " + w.ytdEnd : "Year to date"}
          />
        </KpiLink>
        <KpiLink href={invoiceOverview}>
          {hasOwn(data, "lytd") ? (
            <KPICard title="LYTD" value={compactMoney(data?.lytd || 0)} subtitle={w.lytdStart ? w.lytdStart + " → " + w.lytdEnd : "Last year to date"} />
          ) : (
            <PulseCard />
          )}
        </KpiLink>
          </>
        )}
      </div>

      {data && hasPriorSales ? <BriefCompareChart compare={compare} /> : (
        <div className="h-64 rounded-xl border border-m-border bg-m-card animate-pulse mb-8" />
      )}

      <p className="text-[11px] text-m-text-muted mt-8">
        As of {w.asOf || "—"}
        {data?.gradeLetter ? " · sales grade " + data.gradeLetter : ""}
        {health ? " · " + health.toLowerCase() : ""}
      </p>
    </div>
  );
}
