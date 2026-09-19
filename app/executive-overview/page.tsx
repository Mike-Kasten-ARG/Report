"use client";
// @ts-nocheck

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { BriefDrillChrome, BriefFollowUpChips, BriefKpiDrill } from "../components/BriefCardDrill";
import KPICard from "../components/KPICard";
import MorningBriefSubnav from "../components/MorningBriefSubnav";
import {
  ChartSkeleton,
  CommentarySkeleton,
  DataTimestamp,
  KpiSkeleton,
  KpiSkeletonGrid,
  LoadStatus,
  TableSkeleton,
} from "../components/DashLoadStates";
import { compactMoney } from "../components/OpenOrderControls";
import { PredictionCredibility } from "../components/PredictionCredibility";
import { UiEmpty, UiError } from "../components/UiStates";
import { WhyDownChip } from "../components/WhyDownChip";
import { openAskMike } from "../lib/askMikeOpen";
import { whyDownContextFromFilters } from "../lib/bi/whyDown";
import { briefCardDrill, briefHealthFollowUps, filtersFromBriefQuery } from "../lib/briefCardDrill";
import { formatDate, formatDateRange } from "../lib/format/display";
import { fmtPct } from "../lib/glFormat";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../lib/nav/tabs";
import { briefYtdVsLytdPct, filterBriefExceptions } from "../lib/briefSalesGrade";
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

function trendText(pct: number | null | undefined, vs: string) {
  if (pct == null || !Number.isFinite(pct)) return undefined;
  const rounded = Math.round(pct * 1000) / 10;
  return (rounded >= 0 ? "+" : "") + rounded + "% vs " + vs;
}

function gradeChipClass(letter: string) {
  if (letter === "—" || letter === "-" || !letter) return "bg-white/5 text-m-text-muted border-m-border";
  if (letter === "A" || letter === "B+" || letter === "B") return "bg-green-500/20 text-green-300 border-green-500/40";
  if (letter === "C+" || letter === "C") return "bg-yellow-500/20 text-yellow-200 border-yellow-500/40";
  return "bg-red-500/20 text-red-300 border-red-500/40";
}

function healthChipClass(health: string) {
  if (health === "Unscored") return "bg-white/5 text-m-text-muted border-m-border";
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

function PulseCard() {
  return <KpiSkeleton />;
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
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const canAskMike = canAccessTab(
    {
      isMaster: !!(session && session.user && session.user.isMaster),
      allowedTabs: session && session.user ? session.user.allowedTabs : null,
    },
    ASK_MIKE_TAB_ID
  );
  const filters = filtersFromBriefQuery({
    year: query.year,
    month: query.month,
    salesman: query.salesman,
    branch: query.branch,
    productLine: query.productLine,
    priceGroup: query.priceGroup,
    customer: searchParams.get("customer") || "",
    vendor: searchParams.get("vendor") || "",
    product: searchParams.get("product") || searchParams.get("prod") || "",
  });
  const { data, loading, filling, error, fromCache, cachedAt, fetchedAt } = useBriefLoad(query.suffix);

  const w = data?.windows || {};
  const hrefs = data?.hrefs || {};
  const ytdVsLytdPct = briefYtdVsLytdPct(data);
  const exceptions = filterBriefExceptions(data?.exceptions, {
    gradeLetter: data?.gradeLetter,
    gradeScore: data?.gradeScore,
    ytd: data?.ytd,
    lytd: data?.lytd,
    ytdVsLytdPct: ytdVsLytdPct,
  });
  const gradeLetter = data?.gradeLetter || "—";
  const mom = data?.momDelta;
  const momUp = Number(mom) >= 0;
  const momClass =
    mom == null || !Number.isFinite(Number(mom))
      ? "text-xs text-m-text-muted"
      : "text-sm font-medium " + (momUp ? "text-green-400" : "text-red-400");
  const yesterdaySub = w.yesterday ? "Invoices on " + formatDate(w.yesterday) : "Prior calendar day";
  const thisWeekSub = w.thisWeekStart ? formatDateRange(w.thisWeekStart, w.thisWeekEnd) : "This week (Sun–Sat)";
  const lastWeekSub = w.lastWeekStart ? formatDateRange(w.lastWeekStart, w.lastWeekEnd) : "Last week (Sun–Sat)";
  const mtdSub = w.mtdStart ? formatDateRange(w.mtdStart, w.mtdEnd) : "Month to date";
  const hasPriorSales = hasOwn(data, "lmtd") && hasOwn(data, "lytd");
  const hasWeekSales = hasOwn(data, "thisWeek") && hasOwn(data, "lastWeek");
  const thisWeekVsLastWeekPct =
    data?.thisWeekVsLastWeekPct != null ? data.thisWeekVsLastWeekPct : vsPct(data?.thisWeek, data?.lastWeek);
  const mtdVsLmtdPct = data?.mtdVsLmtdPct != null ? data.mtdVsLmtdPct : vsPct(data?.mtd, data?.lmtd);
  const compare = [
    { name: "MTD", thisSpan: data?.mtd || 0, priorSpan: data?.lmtd || 0 },
    { name: "YTD", thisSpan: data?.ytd || 0, priorSpan: data?.lytd || 0 },
  ];
  const brief = data?.mikeBrief || {};
  const health = brief.health || data?.health || "";
  const drivers = Array.isArray(brief.drivers) ? brief.drivers : [];
  const actions = Array.isArray(brief.actions) ? brief.actions : [];
  const snap = {
    health: health,
    yesterday: data?.yesterday,
    thisWeek: data?.thisWeek,
    lastWeek: data?.lastWeek,
    mtd: data?.mtd,
    lmtd: data?.lmtd,
    ytd: data?.ytd,
    lytd: data?.lytd,
    ar: data?.ar,
    arOverdue: data?.arOverdue,
    ap: data?.ap,
    inventoryValue: data?.inventoryValue,
    workingCapital: data?.workingCapital,
    momDelta: data?.momDelta,
    monthScore: data?.monthScore,
    priorMonthScore: data?.priorMonthScore,
  };
  const healthDrill = briefCardDrill("mike-says", filters, snap);
  const followUps = briefHealthFollowUps(filters, snap);
  const drills = {
    ar: briefCardDrill("ar", filters, snap),
    ap: briefCardDrill("ap", filters, snap),
    inventory: briefCardDrill("inventory", filters, snap),
    workingCapital: briefCardDrill("working-capital", filters, snap),
    yesterday: briefCardDrill("yesterday", filters, snap),
    thisWeek: briefCardDrill("this-week", filters, snap),
    lastWeek: briefCardDrill("last-week", filters, snap),
    mtd: briefCardDrill("mtd", filters, snap),
    lmtd: briefCardDrill("lmtd", filters, snap),
    ytd: briefCardDrill("ytd", filters, snap),
    lytd: briefCardDrill("lytd", filters, snap),
  };

  const exceptionItems = [];
  for (let i = 0; i < exceptions.length; i++) {
    const row = exceptions[i];
    const severity = String(row.severityLabel || "watch");
    const drill = briefCardDrill("exception", filters, {
      exception: {
        id: row.id,
        title: row.title,
        metric: row.metric,
        why: row.why || row.detail,
        href: row.href || "/executive-overview",
      },
      momDelta: data?.momDelta,
      monthScore: data?.monthScore,
      priorMonthScore: data?.priorMonthScore,
    });
    exceptionItems.push(
      <li key={row.id} className="py-3">
        <Link
          href={drill.dashHref}
          className="flex items-start justify-between gap-4 hover:bg-white/5 -mx-2 px-2 rounded"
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
        <div className="-mx-2 px-2">
          <BriefDrillChrome drill={drill} canAskMike={canAskMike} />
        </div>
      </li>
    );
  }

  const forecastsReady = Array.isArray(data?.predictionGroups) && data.predictionGroups.length;
  const showForecastSkeleton = !forecastsReady && (filling || (loading && !data));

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
      <DataTimestamp
        asOf={w.asOf}
        calculatedAt={fetchedAt || data?.predictAsOf || data?.asOf}
        cachedAt={fromCache ? cachedAt : null}
        refreshing={!!(fromCache && (loading || filling))}
        extra="AR, AP, and inventory are current positions · sales follow sidebar year / month / salesman / branch"
      />
      <LoadStatus
        loading={loading && !data}
        filling={filling}
        fromCache={fromCache}
        personality={
          filling
            ? fromCache
              ? "Cached brief is up — filling LMTD, ops, shorts, and forecasts…"
              : "KPIs first. Filling charts, shorts, and forecasts…"
            : undefined
        }
      />

      {error && !data ? <UiError title="" error={error} /> : null}

      <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Position</h2>
      {!data ? (
        <KpiSkeletonGrid count={4} colsClass="grid-cols-2 lg:grid-cols-4" />
      ) : (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <BriefKpiDrill drill={drills.ar} canAskMike={canAskMike}>
          <KPICard
            title="Current AR"
            value={compactMoney(data?.ar || 0)}
            subtitle={
              data?.ar
                ? compactMoney(data.arOverdue || 0) + " overdue (" + fmtPct(data.arOverduePct) + ")"
                : "Open receivables"
            }
          />
        </BriefKpiDrill>
        <BriefKpiDrill drill={drills.ap} canAskMike={canAskMike}>
          <KPICard
            title="Current AP"
            value={compactMoney(data?.ap || 0)}
            subtitle={data?.apOverdue ? compactMoney(data.apOverdue) + " overdue" : "Open payables"}
          />
        </BriefKpiDrill>
        <BriefKpiDrill drill={drills.inventory} canAskMike={canAskMike}>
          <KPICard
            title="Inventory value"
            value={compactMoney(data?.inventoryValue || 0)}
            subtitle="On-hand stock value across warehouses"
          />
        </BriefKpiDrill>
        <BriefKpiDrill drill={drills.workingCapital} canAskMike={canAskMike}>
          <KPICard
            title="AR + Inv − AP"
            value={compactMoney(data?.workingCapital || 0)}
            subtitle="Rough working capital from the three ledgers"
          />
        </BriefKpiDrill>
      </div>
      )}

      <h2 className="text-sm font-medium text-m-text-muted uppercase tracking-wide mb-3">Sales</h2>
      {!data ? (
        <KpiSkeletonGrid count={7} colsClass="grid-cols-2 lg:grid-cols-4 xl:grid-cols-7" />
      ) : (
      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-4 mb-8">
        <BriefKpiDrill drill={drills.yesterday} canAskMike={canAskMike}>
          <KPICard title="Yesterday" value={compactMoney(data?.yesterday || 0)} subtitle={yesterdaySub} />
        </BriefKpiDrill>
        <BriefKpiDrill drill={drills.thisWeek} canAskMike={canAskMike}>
          <KPICard
            title="This Week's Sales"
            value={compactMoney(data?.thisWeek || 0)}
            trend={hasWeekSales ? trendText(thisWeekVsLastWeekPct, "last week") : undefined}
            trendUp={(thisWeekVsLastWeekPct || 0) >= 0}
            subtitle={thisWeekSub}
          />
        </BriefKpiDrill>
        <BriefKpiDrill drill={drills.lastWeek} canAskMike={canAskMike}>
          <KPICard title="Last Week's Sales" value={compactMoney(data?.lastWeek || 0)} subtitle={lastWeekSub} />
        </BriefKpiDrill>
        <BriefKpiDrill drill={drills.mtd} canAskMike={canAskMike}>
          <KPICard
            title="MTD"
            value={compactMoney(data?.mtd || 0)}
            trend={hasPriorSales ? trendText(mtdVsLmtdPct, "LMTD") : undefined}
            trendUp={(mtdVsLmtdPct || 0) >= 0}
            subtitle={mtdSub}
          />
        </BriefKpiDrill>
        {hasOwn(data, "lmtd") ? (
          <BriefKpiDrill drill={drills.lmtd} canAskMike={canAskMike}>
            <KPICard title="LMTD" value={compactMoney(data?.lmtd || 0)} subtitle={w.lmtdStart ? formatDateRange(w.lmtdStart, w.lmtdEnd) : "Last month to date"} />
          </BriefKpiDrill>
        ) : (
          <PulseCard />
        )}
        <BriefKpiDrill drill={drills.ytd} canAskMike={canAskMike}>
          <KPICard
            title="YTD"
            value={compactMoney(data?.ytd || 0)}
            trend={hasPriorSales ? trendText(ytdVsLytdPct, "LYTD") : undefined}
            trendUp={(ytdVsLytdPct || 0) >= 0}
            subtitle={w.ytdStart ? formatDateRange(w.ytdStart, w.ytdEnd) : "Year to date"}
          />
        </BriefKpiDrill>
        {hasOwn(data, "lytd") ? (
          <BriefKpiDrill drill={drills.lytd} canAskMike={canAskMike}>
            <KPICard title="LYTD" value={compactMoney(data?.lytd || 0)} subtitle={w.lytdStart ? formatDateRange(w.lytdStart, w.lytdEnd) : "Last year to date"} />
          </BriefKpiDrill>
        ) : (
          <PulseCard />
        )}
      </div>
      )}

      {data && hasPriorSales ? <BriefCompareChart compare={compare} /> : <ChartSkeleton />}

      {!data && (loading || filling) ? (
        <CommentarySkeleton />
      ) : (
      <div className="bg-m-card rounded-xl p-6 border border-m-accent/40 mb-6 ui-commentary">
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
            <WhyDownChip
              context={whyDownContextFromFilters("brief", "sales_grade", "mom", filters, {
                label: "Sales grade",
                current: data?.monthScore,
                prior: data?.priorMonthScore,
                delta: mom,
              })}
            />
            {canAskMike ? (
              <button
                type="button"
                onClick={function () {
                  openAskMike(healthDrill.whyQuestion, {
                    whyDownContext: healthDrill.whyDownContext || null,
                  });
                }}
                className="min-h-11 text-[11px] font-medium text-m-accent hover:text-white px-2"
              >
                Ask why
              </button>
            ) : null}
            {healthDrill.mike360 ? (
              <Link
                href={healthDrill.mike360.href}
                className="min-h-11 inline-flex items-center text-[11px] font-medium text-m-text-muted hover:text-m-accent px-2"
              >
                {healthDrill.mike360.label}
              </Link>
            ) : null}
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
        <BriefFollowUpChips items={followUps} canAskMike={canAskMike} />
        {data?.mikeSource === "rules" ? (
          <p className="text-[10px] text-m-text-muted mt-3">Rule-based read while Ask Mike credentials are unavailable. Not an AI interpretation.</p>
        ) : data?.mikeSource ? (
          <p className="text-[10px] text-m-text-muted mt-3">Ask Mike interpretation on top of the rule-based books.</p>
        ) : null}
      </div>
      )}

      {!data && (loading || filling) ? (
        <TableSkeleton title="Needs attention" rows={3} />
      ) : (
      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-8">
        <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Needs attention</p>
        {!exceptions.length ? (
          <UiEmpty>Nothing flashing on the exception list.</UiEmpty>
        ) : (
          <ul className="divide-y divide-m-border">{exceptionItems}</ul>
        )}
      </div>
      )}

      {forecastsReady ? (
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
                      {item && item.method === "ai" ? "AI interpretation" : item && item.method === "trend" ? "Trend" : "Rules"}
                    </span>
                    <p className="text-white text-sm font-medium">{group.typeLabel}</p>
                    {item && !item.insufficientData ? (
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
                      <PredictionCredibility item={item} />
                      {item.href ? (
                        <Link href={item.href} className="ui-drilldown mt-1 inline-block">
                          {item.action}
                        </Link>
                      ) : (
                        <p className="text-[11px] text-m-text-muted mt-1">{item.action}</p>
                      )}
                      <BriefDrillChrome
                        drill={briefCardDrill("prediction", filters, {
                          prediction: {
                            forecast: item.forecast,
                            action: item.action,
                            href: item.href,
                            typeLabel: group.typeLabel,
                          },
                        })}
                        canAskMike={canAskMike}
                      />
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : showForecastSkeleton ? (
        <TableSkeleton title="Forecasts — not facts" rows={3} />
      ) : null}

      <p className="text-[11px] text-m-text-muted mt-8">
        {w.asOf ? formatDate(w.asOf) : "As of —"}
        {data?.gradeLetter ? " · sales grade " + data.gradeLetter : ""}
        {health ? " · " + health.toLowerCase() : ""}
      </p>
    </div>
  );
}
