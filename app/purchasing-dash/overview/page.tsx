"use client";
// @ts-nocheck

import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import DashSliceRetry from "../../components/DashSliceRetry";
import { ChartSkeleton, DataTimestamp, KpiSkeletonGrid, TableSkeleton } from "../../components/DashLoadStates";
import KPICard from "../../components/KPICard";
import PurchasingFilters from "../../components/PurchasingFilters";
import { compactCount, compactMoney } from "../../components/OpenOrderControls";
import { UiError } from "../../components/UiStates";
import { formatMonth, UNAVAILABLE_LABEL } from "../../lib/format/display";
import { NO_RECEIPT_DATA_LOADED } from "../../lib/receiptFeed";
import { usePurchasingQuery } from "../../lib/usePurchasingQuery";
import { dashSliceSectionState } from "../../lib/dashSliceLoad";
import { progressiveDashUrls, useCoreThenSlices } from "../../lib/useCoreThenSlices";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function pctLabel(rate: any) {
  if (rate == null || !Number.isFinite(rate)) return UNAVAILABLE_LABEL;
  return (rate * 100).toFixed(1) + "%";
}

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return UNAVAILABLE_LABEL;
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return UNAVAILABLE_LABEL;
  return compactCount(Number(value));
}

function lateSplitSubtitle(dollars: any, action: string) {
  if (dollars == null || !Number.isFinite(Number(dollars)) || !(Number(dollars) > 0)) return action;
  return compactMoney(Number(dollars)) + " open · " + action;
}

export default function PurchasingOverviewPage() {
  const query = usePurchasingQuery();
  const urls = progressiveDashUrls("/api/purchasing/overview/core", "/api/purchasing/overview", query.suffix);
  const { data, loading, filling, error, slicesFailed, retry } = useCoreThenSlices(urls.core, urls.slices);

  if (error && !data) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Purchasing Overview</h1>
        <UiError title="" error={error} onRetry={retry} />
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-2">Purchasing Overview</h1>
        <p className="text-sm text-m-text-muted mb-4" role="status">
          Reading the books… KPIs first.
        </p>
        <KpiSkeletonGrid count={7} colsClass="grid-cols-2 lg:grid-cols-4" />
        <TableSkeleton title="Needs attention" rows={3} />
        <ChartSkeleton />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};
  const windows = data?.windows || {};
  const attention = data?.needsAttention || [];
  const topVendors = data?.topVendors || [];
  const monthly = data?.monthly || [];
  const kpiLabel = data?.kpiLabel || "YTD";
  const pastPromiseClass = kpis.pastPromisePos ? "text-alert-critical text-xl sm:text-2xl" : undefined;
  const agedNoDueClass = kpis.agedNoDuePos ? "text-alert-critical text-xl sm:text-2xl" : undefined;
  const ruleNote = data?.ruleNote ? (
    <p className="text-[11px] text-m-text-muted mb-6">{data.ruleNote}</p>
  ) : null;
  const monthlyState = dashSliceSectionState({ filling: filling, failed: slicesFailed, rows: monthly });
  const vendorState = dashSliceSectionState({ filling: filling, failed: slicesFailed, rows: topVendors });
  const attentionState = dashSliceSectionState({ filling: filling, failed: slicesFailed, rows: attention });
  const linesCompleteFailed = !!(slicesFailed && (kpis.pctLinesComplete == null || !Number.isFinite(Number(kpis.pctLinesComplete))));
  const attentionItems = [];
  for (let i = 0; i < attention.length; i++) {
    const row = attention[i];
    attentionItems.push(
      <li key={row.id}>
        <Link href={(row.href || "/purchasing-dash/late-inbound") + (query.hrefSuffix || query.suffix)} className="flex items-start justify-between gap-3 py-3 hover:bg-white/5 -mx-2 px-2 rounded">
          <div>
            <p className="text-white text-sm font-medium">{row.title}</p>
            <p className="text-xs text-m-text-muted mt-1">{row.detail}</p>
          </div>
          <span className="text-[11px] text-m-accent whitespace-nowrap mt-0.5">Open →</span>
        </Link>
      </li>
    );
  }
  const attentionBody = attentionState === "error" ? (
    <DashSliceRetry error={error} onRetry={retry} kicker="Needs attention" />
  ) : !attention.length ? (
    <p className="text-sm text-m-text-muted">Nothing flashing on open POs or receipts.</p>
  ) : (
    <ul className="divide-y divide-m-border">{attentionItems}</ul>
  );
  const receiptFeedLoaded = data?.receiptFeedLoaded === true;
  const monthlyBody = monthlyState === "error" ? (
    <DashSliceRetry error={error} onRetry={retry} kicker="Ordered vs received" />
  ) : monthlyState === "empty" || !monthly.length ? (
    <p className="text-sm text-m-text-muted">No monthly purchasing activity for this filter.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={monthly.map(function (row: { yearmonth?: string; month?: string }) {
          return Object.assign({}, row, { yearmonth: formatMonth(row.yearmonth || row.month) });
        })}
        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
      >
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis dataKey="yearmonth" tick={TICK} />
        <YAxis
          tick={TICK}
          tickFormatter={(v) => (Number(v) === 0 && !receiptFeedLoaded ? "" : compactMoney(Number(v)))}
        />
        <Tooltip formatter={(v) => compactMoney(Number(v || 0))} />
        <Legend />
        <Bar dataKey="ordered" name="Ordered" fill="#c2185b" radius={[4, 4, 0, 0]} />
        {receiptFeedLoaded ? <Bar dataKey="received" name="Received" fill="#7dd3fc" radius={[4, 4, 0, 0]} /> : null}
      </BarChart>
    </ResponsiveContainer>
  );
  const vendorBody = vendorState === "error" ? (
    <DashSliceRetry error={error} onRetry={retry} kicker="Top vendors by open $" />
  ) : !topVendors.length ? (
    <p className="text-sm text-m-text-muted">No open vendor dollars.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={topVendors} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
        <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
        <Tooltip formatter={(v) => compactMoney(Number(v || 0))} />
        <Bar dataKey="value" name="Open $" fill="#c2185b" radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Purchasing Overview</h1>
        <PurchasingFilters
          vendors={catalogs.vendors || []}
          buyers={catalogs.buyers || []}
          warehouses={catalogs.warehouses || []}
          vendor={query.vendor}
          buyer={query.buyer}
          warehouse={query.warehouse}
        />
      </div>
      <DataTimestamp
        asOf={windows.asOf}
        extra="Year and month set ordered and received totals. Branch applies."
      />
      {ruleNote}
      {filling ? <p className="text-[11px] text-m-accent mb-4">Loading vendors, monthly activity, and catalogs…</p> : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8 items-stretch min-w-0">
        <KPICard
          title="Open POs"
          value={kpiCount(kpis.openPoCount)}
          subtitle="Still open"
          drilldown={{ dash: "purchasing", metric: "poOpenCount" }}
        />
        <KPICard
          title="Open PO $"
          value={kpiMoney(kpis.openPoValue)}
          subtitle="Still open or not marked closed"
          drilldown={{ dash: "purchasing", metric: "poOpenValue" }}
        />
        <KPICard
          title={kpiLabel + " ordered"}
          value={kpiMoney(kpis.orderedValueYtd)}
          trend={kpis.orderedTrend}
          trendUp={kpis.orderedTrendUp}
          subtitle="By purchase-order date"
          drilldown={{ dash: "purchasing", metric: "poOrderedYtd" }}
        />
        <KPICard
          title={kpiLabel + " received"}
          value={receiptFeedLoaded ? kpiMoney(kpis.receivedValueYtd) : NO_RECEIPT_DATA_LOADED}
          status={!receiptFeedLoaded}
          trend={receiptFeedLoaded ? kpis.receivedTrend : undefined}
          trendUp={receiptFeedLoaded ? kpis.receivedTrendUp : undefined}
          subtitle={receiptFeedLoaded ? "By receipt date" : NO_RECEIPT_DATA_LOADED}
          drilldown={receiptFeedLoaded ? { dash: "purchasing", metric: "poReceivedYtd" } : undefined}
        />
        <KPICard
          title="% lines complete"
          value={pctLabel(kpis.pctLinesComplete)}
          status={pctLabel(kpis.pctLinesComplete) === UNAVAILABLE_LABEL}
          valueError={linesCompleteFailed}
          onRetry={linesCompleteFailed ? retry : undefined}
          subtitle="Share of PO lines that are complete"
          drilldown={linesCompleteFailed ? undefined : { dash: "purchasing", metric: "poLinesComplete" }}
        />
        <KPICard
          title="Past promise"
          value={kpiCount(kpis.pastPromisePos)}
          valueClassName={pastPromiseClass}
          fitValue
          subtitle={lateSplitSubtitle(kpis.pastPromiseValue, "Chase a missed delivery")}
          drilldown={{ dash: "purchasing", metric: "poLateInbound" }}
        />
        <KPICard
          title="No promise date"
          value={kpiCount(kpis.agedNoDuePos)}
          valueClassName={agedNoDueClass}
          fitValue
          subtitle={lateSplitSubtitle(kpis.agedNoDueValue, "Aged 14+ days · get a date")}
          drilldown={{ dash: "purchasing", metric: "poLateInbound" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-8">
        <div className="xl:col-span-8">
          <ChartContainer title="Ordered vs received (last 12 months)" loading={monthlyState === "loading"}>
            <div className="h-72">{monthlyBody}</div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-4 space-y-6">
          <div className="bg-m-card rounded-lg p-5 border border-m-border">
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Needs attention</p>
            {attentionBody}
          </div>
          <ChartContainer title="Top vendors by open $" loading={vendorState === "loading"}>
            <div className="h-56">{vendorBody}</div>
          </ChartContainer>
        </div>
      </div>
    </div>
  );
}
