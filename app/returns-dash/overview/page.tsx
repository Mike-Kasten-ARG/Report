"use client";

import { useEffect, useState } from "react";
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
import { useDrillMenu } from "../../components/ContextMenu";
import KPICard from "../../components/KPICard";
import ReturnsFilters from "../../components/ReturnsFilters";
import { compactCount, compactMoney } from "../../components/OpenOrderControls";
import { useReturnsQuery } from "../../lib/useReturnsQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function pctLabel(rate: any) {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return (rate * 100).toFixed(1) + "%";
}

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

export default function ReturnsOverviewPage() {
  const query = useReturnsQuery();
  const { go } = useDrillMenu();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/returns/overview" + query.suffix)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) setError(d.error);
        else setData(d);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [query.suffix]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Returns Overview</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};
  const windows = data?.windows || {};
  const attention = data?.needsAttention || [];
  const topCustomers = data?.topCustomers || [];
  const topProducts = data?.topProducts || [];
  const monthly = data?.monthly || [];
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
  const attentionBody = !attention.length ? (
    <p className="text-sm text-m-text-muted">No accounts or SKUs with rising returns vs the prior period.</p>
  ) : (
    <ul className="divide-y divide-m-border">{attentionItems}</ul>
  );
  const monthlyBody = !monthly.length ? (
    <p className="text-sm text-m-text-muted">No monthly return activity for this filter.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
  const customerBody = !topCustomers.length ? (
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
  const productBody = !topProducts.length ? (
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
  const ruleNote = data?.ruleNote ? <p className="text-[11px] text-m-text-muted mb-6">{data.ruleNote}</p> : null;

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
        As of {windows.asOf || "—"}. Return lines are nte_invoice_d QTY.SHP &lt; 0, joined to nte_invoice_h. Sidebar year / month / salesman / branch apply.
      </p>
      {ruleNote}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <KPICard
          title="Return $"
          value={kpiMoney(kpis.returnSales)}
          trend={kpis.returnTrend}
          trendUp={kpis.returnTrendUp}
          subtitle="Abs LINE.EXT on return lines"
          drilldown={{ dash: "returns", metric: "returnSales" }}
        />
        <KPICard
          title="% of sales"
          value={pctLabel(kpis.pctOfSales)}
          subtitle="Vs positive QTY.SHP sales"
          drilldown={{ dash: "returns", metric: "returnRate" }}
        />
        <KPICard
          title="Return lines"
          value={kpiCount(kpis.returnLines)}
          subtitle="QTY.SHP < 0"
          drilldown={{ dash: "returns", metric: "returnLines" }}
        />
        <KPICard
          title="Return qty"
          value={kpiCount(kpis.returnQty)}
          subtitle="Absolute QTY.SHP"
          drilldown={{ dash: "returns", metric: "returnQty" }}
        />
        <KPICard
          title="Return GP $"
          value={kpiMoney(kpis.returnGp)}
          subtitle="Abs LINE.NET.GP$"
          drilldown={{ dash: "returns", metric: "returnGp" }}
        />
        <KPICard
          title="Gross sales $"
          value={kpiMoney(kpis.grossSales)}
          subtitle="Positive qty LINE.EXT"
          drilldown={{ dash: "invoice", metric: "totalRevenue" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-8">
        <div className="xl:col-span-8">
          <ChartContainer title="Return $ vs prior year (last 12 months)">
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
        <ChartContainer title="Top customers by return $">
          <div className="h-56">{customerBody}</div>
        </ChartContainer>
        <ChartContainer title="Top products by return $">
          <div className="h-56">{productBody}</div>
        </ChartContainer>
      </div>
    </div>
  );
}
