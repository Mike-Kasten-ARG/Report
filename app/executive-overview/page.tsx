"use client";
// @ts-nocheck

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { BriefDrillChrome, BriefFollowUpChips, BriefKpiDrill } from "../components/BriefCardDrill";
import { CardEmpty, CardError, CardLoading, KpiCardSkeleton } from "../components/chrome";
import KPICard from "../components/KPICard";
import MorningBriefSubnav from "../components/MorningBriefSubnav";
import {
  ChartSkeleton,
  DataTimestamp,
  LoadStatus,
} from "../components/DashLoadStates";
import { compactMoney } from "../components/OpenOrderControls";
import { PredictionCredibility } from "../components/PredictionCredibility";
import { UiError } from "../components/UiStates";
import Icon from "../components/icons/Icon";
import { WhyDownChip } from "../components/WhyDownChip";
import { openAskMike } from "../lib/askMikeOpen";
import { whyDownContextFromFilters } from "../lib/bi/whyDown";
import { briefCardDrill, briefHealthFollowUps, filtersFromBriefQuery } from "../lib/briefCardDrill";
import { fmtPct } from "../lib/glFormat";
import {
  COPY,
  formatAlertSeverity,
  formatAsOf,
  formatForecastConfidence,
  formatForecastKind,
  formatLastCalculated,
  formatUiDate,
  formatUiDateRange,
} from "../lib/copy/format";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../lib/nav/tabs";
import { briefSectionReady, briefSectionState } from "../lib/briefReadiness";
import { briefYtdVsLytdPct, filterBriefExceptions } from "../lib/briefSalesGrade";
import PickOneTenantNotice from "../components/PickOneTenantNotice";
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
  if (label === "Critical") return "bg-red-500/20 text-red-300 border-red-500/40";
  if (label === "Warning") return "bg-orange-500/20 text-orange-200 border-orange-500/40";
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
  return <KpiCardSkeleton />;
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
  const { data, loading, filling, error, fromCache, cachedAt, fetchedAt, slicesFailed } = useBriefLoad(query.suffix);
  const sectionExtras = { filling: filling, slicesFailed: slicesFailed };
  const exceptionsReady = briefSectionReady(data, "exceptions", sectionExtras);
  const healthReady = briefSectionReady(data, "health", sectionExtras);
  const growthReady = briefSectionReady(data, "growth", sectionExtras);
  const arOverdueReady = briefSectionReady(data, "arOverdue", sectionExtras);
  const arOverdueState = briefSectionState(data, "arOverdue", sectionExtras);
  const forecastsState = briefSectionState(data, "forecasts", sectionExtras);
  const exceptionsState = briefSectionState(data, "exceptions", sectionExtras);

  const w = data?.windows || {};
  const hrefs = data?.hrefs || {};
  const ytdVsLytdPct = growthReady ? briefYtdVsLytdPct(data) : null;
  const rawExceptions = Array.isArray(data?.exceptions) ? data.exceptions : [];
  const visibleExceptions = exceptionsReady
    ? rawExceptions
    : rawExceptions.filter(function (row: { id?: string }) {
        return row && row.id === "ar-overdue" && arOverdueReady;
      });
  const exceptions = filterBriefExceptions(visibleExceptions, {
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
  const yesterdaySub = w.yesterday ? "Invoices on " + (formatUiDate(w.yesterday) || w.yesterday) : "Prior calendar day";
  const thisWeekSub = formatUiDateRange(w.thisWeekStart, w.thisWeekEnd) || "This week (Sun–Sat)";
  const lastWeekSub = formatUiDateRange(w.lastWeekStart, w.lastWeekEnd) || "Last week (Sun–Sat)";
  const mtdSub = formatUiDateRange(w.mtdStart, w.mtdEnd) || "Month to date";
  const lmtdSub = formatUiDateRange(w.lmtdStart, w.lmtdEnd) || "Last month to date";
  const ytdSub = formatUiDateRange(w.ytdStart, w.ytdEnd) || "Year to date";
  const lytdSub = formatUiDateRange(w.lytdStart, w.lytdEnd) || "Last year to date";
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
  const health = healthReady ? brief.health || data?.health || "" : "";
  const drivers = healthReady && Array.isArray(brief.drivers) ? brief.drivers : [];
  const actions = healthReady && Array.isArray(brief.actions) ? brief.actions : [];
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
    const severity = formatAlertSeverity(row.severityLabel);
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
          <span className="inline-flex items-center gap-0.5 text-[11px] text-drill whitespace-nowrap mt-0.5">
            {COPY.view}
            <Icon name="chevron-right" size={16} />
          </span>
        </Link>
        <div className="-mx-2 px-2">
          <BriefDrillChrome drill={drill} canAskMike={canAskMike} />
        </div>
      </li>
    );
  }

  const pickOne = data && data.unconvertedCombined;
  const arPickOne = !!(pickOne && pickOne.ar);
  const forecastsPickOne = !!(pickOne && pickOne.forecasts);
  const someTilesNeedTenant = !!(arPickOne || forecastsPickOne);
  const forecastsReady =
    !forecastsPickOne && forecastsState === "ready" && Array.isArray(data?.predictionGroups) && data.predictionGroups.length;
  const showForecastSkeleton = !forecastsPickOne && forecastsState === "pending" && (filling || loading || !data);
  const showForecastUnavailable = !forecastsPickOne && (forecastsState === "unavailable" || forecastsState === "error");

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-1">
        <h1 className="inline-flex items-center gap-2 text-2xl font-semibold tracking-tight text-kpi-primary">
          <span className="icon-well icon-well-nav">
            <Icon name="coffee" size={20} />
          </span>
          Morning Brief
        </h1>
        <a
          href={"/api/executive-overview/pdf" + query.suffix}
          className="ui-btn-primary"
        >
          {COPY.exportBrief}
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
      {someTilesNeedTenant ? (
        <div className="mb-6">
          <PickOneTenantNotice heading="Some tiles need one tenant" testId="pick-one-tenant-tiles" />
        </div>
      ) : null}

      <div className="card-shell card-shell-commentary mb-6">
        <div className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-commentary font-semibold">Mike Says</p>
            <p className="text-sm text-commentary mt-2 italic">“{data?.question || "How healthy is my company?"}”</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {healthReady && health ? (
              <span className={"inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold " + healthChipClass(health)}>
                {health}
              </span>
            ) : (loading || filling) && !healthReady ? (
              <span className="inline-flex h-8 w-20 rounded-full ui-skel" role="status" aria-label="Loading health" />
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
        <p className="text-commentary text-base leading-relaxed mt-4">
          {healthReady
            ? brief.headline || data?.mikeSays || "Mike is still looking at the books."
            : "Mike is still looking at the books."}
        </p>
        {drivers.length ? (
          <div className="mt-5">
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">What&apos;s Driving It</p>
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
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-2">Do This Morning</p>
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
          <p className="text-[10px] text-commentary mt-3">Rule-based read while Ask Mike credentials are unavailable. Not an AI interpretation.</p>
        ) : data?.mikeSource ? (
          <p className="text-[10px] text-commentary mt-3">Ask Mike interpretation on top of the rule-based books.</p>
        ) : null}
        </div>
      </div>

      {exceptionsState === "error" || (slicesFailed && !exceptionsReady) ? (
        <div className="mb-8">
          <CardError kicker={COPY.needsAttention} error={COPY.unavailableExceptions} />
        </div>
      ) : !exceptionsReady && !exceptions.length ? (
        <div className="mb-8">
          <CardLoading kicker={COPY.needsAttention} rows={3} tone="alert" status="Reading the books…" />
        </div>
      ) : exceptionsReady && !exceptions.length ? (
        <div className="mb-8">
          <CardEmpty kicker={COPY.needsAttention} icon="circle-check" tone="commentary">
            {COPY.emptyExceptions}
          </CardEmpty>
        </div>
      ) : !exceptions.length ? (
        <div className="mb-8">
          <CardLoading kicker={COPY.needsAttention} rows={3} tone="alert" status="Reading the books…" />
        </div>
      ) : (
      <div className="card-shell card-shell-alert mb-8">
        <div className="p-5">
        <p className="text-[11px] uppercase tracking-widest text-alert-critical font-semibold mb-3">{COPY.needsAttention}</p>
          <ul className="divide-y divide-m-border">{exceptionItems}</ul>
        </div>
      </div>
      )}

      {forecastsReady ? (
        <div className="card-shell card-shell-forecast mb-8">
          <div className="p-5">
          <p className="text-[11px] uppercase tracking-widest text-forecast font-semibold mb-1">{COPY.forecasts}</p>
          <p className="text-xs text-commentary mb-3">
            {formatLastCalculated(w.asOf || data?.asOf)} · {data.predictDisclaimer || "Rule-based forecasts from the same nightly books. Not midday KPI alerts."}
          </p>
          <ul className="divide-y divide-m-border">
            {data.predictionGroups.map(function (group: any) {
              const item = group.items && group.items[0];
              const kind = formatForecastKind(item?.method || data?.mikeSource || "rules");
              return (
                <li key={group.type} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full border border-forecast/50 px-2 py-0.5 text-[10px] uppercase tracking-wide font-semibold text-forecast">
                      {COPY.forecast}
                    </span>
                    <span className="inline-flex items-center rounded-full border border-m-border px-2 py-0.5 text-[10px] uppercase tracking-wide font-semibold text-commentary">
                      {kind}
                    </span>
                    <p className="text-white text-sm font-medium">{group.typeLabel}</p>
                    {item && !item.insufficientData ? (
                      <span className="text-[11px] text-commentary">
                        {formatForecastConfidence(item.confidence)}
                      </span>
                    ) : null}
                  </div>
                  {group.skipped ? (
                    <>
                      <p className="text-xs text-commentary mt-1">{COPY.insufficientData}</p>
                      {group.skipReason ? <p className="text-xs text-commentary mt-1">{group.skipReason}</p> : null}
                    </>
                  ) : !item ? (
                    <p className="text-xs text-commentary mt-1">
                      {group.type === "collections" ? COPY.unavailableForecasts : COPY.emptyForecasts}
                    </p>
                  ) : (
                    <>
                      <p className="text-sm text-white/85 mt-1">{item.forecast}</p>
                      <PredictionCredibility item={item} />
                      {item.href ? (
                        <Link href={item.href} className="text-[11px] text-drill mt-1 inline-flex items-center gap-0.5">
                          {item.action}
                          <Icon name="chevron-right" size={16} />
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
        </div>
      ) : showForecastSkeleton ? (
        <div className="mb-8">
          <CardLoading
            kicker={COPY.forecasts}
            tone="forecast"
            rows={3}
            status="Loading forecasts…"
          />
        </div>
      ) : forecastsPickOne ? (
        <div className="card-shell card-shell-forecast mb-8">
          <div className="p-5">
            <p className="text-[11px] uppercase tracking-widest text-forecast font-semibold mb-1">{COPY.forecasts}</p>
            <p className="text-sm text-m-text-muted">Single tenant only</p>
          </div>
        </div>
      ) : showForecastUnavailable ? (
        <div className="mb-8">
          <CardError kicker={COPY.forecasts} error={COPY.unavailableForecasts} />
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
        <BriefKpiDrill drill={drills.ar} canAskMike={canAskMike}>
          <KPICard
            title="Current AR"
            value={arPickOne ? "—" : compactMoney(data?.ar || 0)}
            subtitle={
              arPickOne
                ? "Single tenant only"
                : arOverdueState === "error"
                  ? COPY.unavailableOverdue
                  : arOverdueReady
                    ? compactMoney(data.arOverdue || 0) + " overdue (" + fmtPct(data.arOverduePct) + ")"
                    : "Open receivables"
            }
            subtitlePending={!arPickOne && !arOverdueReady && arOverdueState !== "error"}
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
            title="Inventory Value"
            value={compactMoney(data?.inventoryValue || 0)}
            subtitle="On-hand stock value across warehouses"
          />
        </BriefKpiDrill>
        <BriefKpiDrill drill={drills.workingCapital} canAskMike={canAskMike}>
          <KPICard
            title="AR + Inv − AP"
            value={arPickOne ? "—" : compactMoney(data?.workingCapital || 0)}
            subtitle={arPickOne ? "Single tenant only" : "Rough working capital from the three ledgers"}
            tone="secondary"
          />
        </BriefKpiDrill>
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
            trend={hasPriorSales && growthReady ? trendText(mtdVsLmtdPct, "LMTD") : undefined}
            trendUp={(mtdVsLmtdPct || 0) >= 0}
            subtitle={mtdSub}
          />
        </BriefKpiDrill>
        {hasOwn(data, "lmtd") ? (
          <BriefKpiDrill drill={drills.lmtd} canAskMike={canAskMike}>
            <KPICard title="LMTD" value={compactMoney(data?.lmtd || 0)} subtitle={lmtdSub} />
          </BriefKpiDrill>
        ) : (
          <PulseCard />
        )}
        <BriefKpiDrill drill={drills.ytd} canAskMike={canAskMike}>
          <KPICard
            title="YTD"
            value={compactMoney(data?.ytd || 0)}
            trend={hasPriorSales && growthReady ? trendText(ytdVsLytdPct, "LYTD") : undefined}
            trendUp={(ytdVsLytdPct || 0) >= 0}
            subtitle={ytdSub}
            tone="primary"
          />
        </BriefKpiDrill>
        {hasOwn(data, "lytd") ? (
          <BriefKpiDrill drill={drills.lytd} canAskMike={canAskMike}>
            <KPICard title="LYTD" value={compactMoney(data?.lytd || 0)} subtitle={lytdSub} />
          </BriefKpiDrill>
        ) : (
          <PulseCard />
        )}
          </>
        )}
      </div>

      {data && hasPriorSales ? <BriefCompareChart compare={compare} /> : <ChartSkeleton />}

      <p className="text-[11px] text-commentary mt-8">
        {formatAsOf(w.asOf)}
        {data?.gradeLetter ? " · sales grade " + data.gradeLetter : ""}
        {health ? " · " + health.toLowerCase() : ""}
      </p>
    </div>
  );
}
