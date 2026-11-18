"use client";

import { useMemo } from "react";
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
import { useDrillMenu } from "../../components/ContextMenu";
import { DashPageSkeleton, TableSkeleton } from "../../components/DashLoadStates";
import KPICard from "../../components/KPICard";
import ReturnsFilters from "../../components/ReturnsFilters";
import { compactCount, compactMoney } from "../../components/OpenOrderControls";
import { AsOfStamp } from "../../components/LocalTimestamp";
import { UiError } from "../../components/UiStates";
import { applyDemoOverlay } from "../../lib/demo/overlay";
import { useDemoMode } from "../../lib/demo/useDemoMode";
import { formatMonth, UNAVAILABLE_LABEL } from "../../lib/format/display";
import { dashSliceSectionState } from "../../lib/dashSliceLoad";
import { RETURNS_OVERVIEW_ERROR } from "../../lib/returnsOverviewMode";
import { progressiveDashUrls, useCoreThenSlices } from "../../lib/useCoreThenSlices";
import { useReturnsQuery } from "../../lib/useReturnsQuery";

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

export default function ReturnsOverviewPage() {
  const query = useReturnsQuery();
  const demo = useDemoMode();
  const { go } = useDrillMenu();
  const urls = progressiveDashUrls("/api/returns/overview/core", "/api/returns/overview", query.suffix);
  const { data, loading, error, filling, slicesFailed, retry } = useCoreThenSlices(urls.core, urls.slices, {
    errorMessage: RETURNS_OVERVIEW_ERROR,
  });
  const view = useMemo(
    function () {
      if (!data) return data;
      return demo.enabled ? applyDemoOverlay(data) : data;
    },
    [data, demo.enabled]
  );

  if (loading && !data) {
    return <DashPageSkeleton title="Returns Overview" kpis={4} charts={1} tables={1} />;
  }

  if (error && !data) {
    return (
      <div>
        <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
          <h1 className="text-2xl font-bold text-white">Returns Overview</h1>
          <ReturnsFilters
            customers={[]}
            products={[]}
            customer={query.customer}
            product={query.product}
          />
        </div>
        <UiError error={error} onRetry={retry} />
      </div>
    );
  }

  const kpis = view?.kpis || {};
  const catalogs = view?.catalogs || {};
  const windows = view?.windows || {};
  const attention = view?.needsAttention || [];
  const topCustomers = view?.topCustomers || [];
  const topProducts = view?.topProducts || [];
  const monthly = view?.monthly || [];
  const attentionItems = [];
  for (let i = 0; i < attention.length; i++) {
    const row = attention[i];
    const hrefBase = row.href || "/returns-dash/lines";
    const join = hrefBase.indexOf("?") >= 0 ? "&" : "?";
    const navSuffix = query.hrefSuffix || query.suffix;
    const href = navSuffix ? hrefBase + join + navSuffix.slice(1) : hrefBase;
    attentionItems.push(
      <li key={row.id}>
        <Link href={href} className="flex items-start justify-between gap-3 py-3 hover:bg-white/5 -mx-2 px-2 rounded">
          <div>
            <p className="text-white text-sm font-medium">{row.title}</p>
            <p className="text-xs text-m-text-muted mt-1">{row.detail}</p>
          </div>
          <span className="text-[11px] text-m-accent whitespace-nowrap mt-0.5">Open →</span>
        </Link>
      </li>
    );
  }
  const monthlyState = dashSliceSectionState({ filling: filling, failed: slicesFailed, rows: monthly });
  const attentionState = dashSliceSectionState({ filling: filling, failed: slicesFailed, rows: attention });
  const customerState = dashSliceSectionState({ filling: filling, failed: slicesFailed, rows: topCustomers });
  const productState = dashSliceSectionState({ filling: filling, failed: slicesFailed, rows: topProducts });
  const attentionBody = attentionState === "loading" ? (
    <TableSkeleton rows={4} />
  ) : attentionState === "error" ? (
    <DashSliceRetry error={error} onRetry={retry} kicker="Needs attention" />
  ) : !attention.length ? (
    <p className="text-sm text-m-text-muted">No accounts or SKUs with rising returns vs the prior period.</p>
  ) : (
    <ul className="divide-y divide-m-border">{attentionItems}</ul>
  );
  const monthlyBody = monthlyState === "error" ? (
    <DashSliceRetry error={error} onRetry={retry} kicker="Return $ vs prior year" />
  ) : !monthly.length ? (
    <p className="text-sm text-m-text-muted">No monthly return activity for this filter.</p>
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
        <YAxis tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
        <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
        <Legend />
        <Bar dataKey="current" name="Return $" fill="#c2185b" radius={[4, 4, 0, 0]} />
        <Bar dataKey="prior" name="Prior year" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
  const customerBody = customerState === "error" ? (
    <DashSliceRetry error={error} onRetry={retry} kicker="Top customers by return $" />
  ) : !topCustomers.length ? (
    <p className="text-sm text-m-text-muted">No return dollars by customer.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={topCustomers}
        layout="vertical"
        margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
        onClick={(e: any) => {
          const label =
            e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
              ? e.activePayload[0].payload.label
              : "";
          if (label) go({ dash: "returns", metric: "returnSales", customer: String(label) });
        }}
      >
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis type="number" tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
        <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
        <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
        <Bar dataKey="value" name="Return $" fill="#c2185b" radius={[0, 4, 4, 0]} cursor="pointer" />
      </BarChart>
    </ResponsiveContainer>
  );
  const productBody = productState === "error" ? (
    <DashSliceRetry error={error} onRetry={retry} kicker="Top products by return $" />
  ) : !topProducts.length ? (
    <p className="text-sm text-m-text-muted">No return dollars by product.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={topProducts}
        layout="vertical"
        margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
        onClick={(e: any) => {
          const label =
            e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
              ? e.activePayload[0].payload.label
              : "";
          if (label) go({ dash: "returns", metric: "returnSales", product: String(label) });
        }}
      >
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis type="number" tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
        <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
        <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
        <Bar dataKey="value" name="Return $" fill="#7dd3fc" radius={[0, 4, 4, 0]} cursor="pointer" />
      </BarChart>
    </ResponsiveContainer>
  );
  const ruleNote = view?.ruleNote ? <p className="text-[11px] text-m-text-muted mb-6">{view.ruleNote}</p> : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Returns Overview</h1>
        <ReturnsFilters
          customers={catalogs.customers || []}
          products={catalogs.products || []}
          customer={query.customer}
          product={query.product}
        />
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        <AsOfStamp value={windows.asOf} fallback="—" />. Return lines are invoice lines with a negative shipped quantity. Voided invoices (number ending in V) are excluded. Year, month, salesman, and branch filters apply.
      </p>
      {ruleNote}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <KPICard
          title="Return $"
          value={kpiMoney(kpis.returnSales)}
          trend={kpis.returnTrend}
          trendUp={kpis.returnTrendUp}
          subtitle="Absolute extended amount on return lines"
          drilldown={{ dash: "returns", metric: "returnSales" }}
        />
        <KPICard
          title="% of sales"
          value={pctLabel(kpis.pctOfSales)}
          subtitle="Vs positive shipped sales"
          drilldown={{ dash: "returns", metric: "returnRate" }}
        />
        <KPICard
          title="Return lines"
          value={kpiCount(kpis.returnLines)}
          subtitle="Negative shipped quantity"
          drilldown={{ dash: "returns", metric: "returnLines" }}
        />
        <KPICard
          title="Return qty"
          value={kpiCount(kpis.returnQty)}
          subtitle="Absolute shipped quantity"
          drilldown={{ dash: "returns", metric: "returnQty" }}
        />
        <KPICard
          title="Return GP $"
          value={kpiMoney(kpis.returnGp)}
          subtitle="Absolute gross profit on return lines"
          drilldown={{ dash: "returns", metric: "returnGp" }}
        />
        <KPICard
          title="Gross sales $"
          value={kpiMoney(kpis.grossSales)}
          subtitle="Positive shipped extended amount"
          drilldown={{ dash: "returns", metric: "grossSales" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-8">
        <div className="xl:col-span-8">
          <ChartContainer title="Return $ vs prior year (last 12 months)" loading={monthlyState === "loading"}>
            <div className="h-72">{monthlyBody}</div>
          </ChartContainer>
        </div>
        <div className="xl:col-span-4">
          <div className="bg-m-card rounded-lg p-5 border border-m-border h-full">
            <p className="text-[11px] uppercase tracking-widest text-m-text-muted font-semibold mb-3">Needs attention</p>
            {attentionBody}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartContainer title="Top customers by return $" loading={customerState === "loading"}>
          <div className="h-56">{customerBody}</div>
        </ChartContainer>
        <ChartContainer title="Top products by return $" loading={productState === "loading"}>
          <div className="h-56">{productBody}</div>
        </ChartContainer>
      </div>
    </div>
  );
}
