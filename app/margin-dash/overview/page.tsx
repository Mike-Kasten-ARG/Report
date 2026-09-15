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
import MarginFilters from "../../components/MarginFilters";
import { compactCount, compactMoney } from "../../components/OpenOrderControls";
import { useMarginQuery } from "../../lib/useMarginQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function pctLabel(pct: any) {
  if (pct == null || !Number.isFinite(Number(pct))) return "—";
  return Number(pct).toFixed(1) + "%";
}

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

export default function MarginOverviewPage() {
  const query = useMarginQuery();
  const { go } = useDrillMenu();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/margin/overview" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Margin Overview</h1>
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
  const monthly = data?.monthly || [];
  const topProducts = data?.topProductsGp || [];
  const bottomProducts = data?.bottomProductsPct || [];
  const topCustomers = data?.topCustomersGp || [];
  const bottomCustomers = data?.bottomCustomersPct || [];

  const attentionItems = [];
  for (let i = 0; i < attention.length; i++) {
    const row = attention[i];
    const hrefBase = row.href || "/margin-dash/products";
    const join = hrefBase.indexOf("?") >= 0 ? "&" : "?";
    const href = query.suffix ? hrefBase + join + query.suffix.slice(1) : hrefBase;
    attentionItems.push(
      <li key={row.id}>
        <Link href={href} className="flex items-start justify-between gap-3 py-3 hover:bg-white/5 -mx-2 px-2 rounded">
          <div>
            <p className="text-white text-sm font-medium">{row.title}</p>
            <p className="text-xs text-m-text-muted mt-1">{row.detail}</p>
          </div>
          <span className="text-[11px] text-[#c2185b] whitespace-nowrap mt-0.5">Open →</span>
        </Link>
      </li>
    );
  }
  const attentionBody = !attention.length ? (
    <p className="text-sm text-m-text-muted">No SKUs or accounts with GP% down 1+ point on $1,000+ of sales.</p>
  ) : (
    <ul className="divide-y divide-m-border">{attentionItems}</ul>
  );
  const monthlyBody = !monthly.length ? (
    <p className="text-sm text-m-text-muted">No monthly margin activity for this filter.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis dataKey="yearmonth" tick={TICK} />
        <YAxis tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
        <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
        <Legend />
        <Bar dataKey="gp" name="GP $" fill="#c2185b" radius={[4, 4, 0, 0]} />
        <Bar dataKey="priorGp" name="Prior year" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );

  function moneyChart(rows: any[], name: string, fill: string, kind: "product" | "customer") {
    if (!rows.length) {
      return <p className="text-sm text-m-text-muted">No {name.toLowerCase()} for this filter.</p>;
    }
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
          onClick={(e: any) => {
            const payload =
              e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                ? e.activePayload[0].payload
                : null;
            if (!payload) return;
            if (kind === "product" && payload.label) go({ metric: "lines", product: String(payload.label) });
            if (kind === "customer" && (payload.cust || payload.label)) {
              go({ metric: "invoices", cust: String(payload.cust || ""), customer: String(payload.label) });
            }
          }}
        >
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis type="number" tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
          <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
          <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
          <Bar dataKey="value" name={name} fill={fill} radius={[0, 4, 4, 0]} cursor="pointer" />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  function pctChart(rows: any[], name: string, fill: string, kind: "product" | "customer") {
    if (!rows.length) {
      return <p className="text-sm text-m-text-muted">No {name.toLowerCase()} for this filter.</p>;
    }
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
          onClick={(e: any) => {
            const payload =
              e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                ? e.activePayload[0].payload
                : null;
            if (!payload) return;
            if (kind === "product" && payload.label) go({ metric: "lines", product: String(payload.label) });
            if (kind === "customer" && (payload.cust || payload.label)) {
              go({ metric: "invoices", cust: String(payload.cust || ""), customer: String(payload.label) });
            }
          }}
        >
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis type="number" tick={TICK} tickFormatter={(v: any) => Number(v).toFixed(1) + "%"} />
          <YAxis type="category" dataKey="label" tick={TICK} width={110} interval={0} />
          <Tooltip formatter={(v: any) => pctLabel(Number(v))} />
          <Bar dataKey="value" name={name} fill={fill} radius={[0, 4, 4, 0]} cursor="pointer" />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  const ruleNote = data?.ruleNote ? <p className="text-[11px] text-m-text-muted mb-6">{data.ruleNote}</p> : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Margin Overview</h1>
        <MarginFilters
          customers={catalogs.customers || []}
          products={catalogs.products || []}
          customer={query.customer}
          product={query.product}
        />
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        As of {windows.asOf || "—"}. Company KPIs are invoice headers (mdse_amt / inv_net_gp_dollar). Product charts
        are line GP. Sidebar year / month / salesman / branch apply.
      </p>
      {ruleNote}

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <KPICard
          title="Sales $"
          value={kpiMoney(kpis.sales)}
          trend={kpis.salesTrend}
          trendUp={kpis.salesTrendUp}
          subtitle="Invoice mdse_amt"
          drilldown={{ metric: "totalRevenue" }}
        />
        <KPICard
          title="GP $"
          value={kpiMoney(kpis.gp)}
          trend={kpis.gpTrend}
          trendUp={kpis.gpTrendUp}
          subtitle="inv_net_gp_dollar"
          drilldown={{ metric: "grossProfit" }}
        />
        <KPICard
          title="GP %"
          value={pctLabel(kpis.gpPct)}
          trend={kpis.gpPctTrend}
          trendUp={kpis.gpPctTrendUp}
          subtitle="GP$ / sales"
          drilldown={{ metric: "grossProfit" }}
        />
        <KPICard
          title="COGS $"
          value={kpiMoney(kpis.cost)}
          subtitle="Sales − GP$ (derived)"
          drilldown={{ metric: "grossProfit" }}
        />
        <KPICard
          title="Invoices"
          value={kpiCount(kpis.invoices)}
          subtitle="Header count"
          drilldown={{ metric: "invoiceCount" }}
        />
        <KPICard
          title="Avg GP $"
          value={kpiMoney(kpis.avgGp)}
          subtitle="GP$ / invoice"
          drilldown={{ metric: "grossProfit" }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-8">
        <div className="xl:col-span-8">
          <ChartContainer title="GP $ vs prior year (last 12 months)">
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Top products by GP $">
          <div className="h-56">{moneyChart(topProducts, "GP $", "#c2185b", "product")}</div>
        </ChartContainer>
        <ChartContainer title="Thinnest product GP % ($1K+ sales)">
          <div className="h-56">{pctChart(bottomProducts, "GP %", "#7dd3fc", "product")}</div>
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartContainer title="Top customers by GP $">
          <div className="h-56">{moneyChart(topCustomers, "GP $", "#c2185b", "customer")}</div>
        </ChartContainer>
        <ChartContainer title="Thinnest customer GP % ($1K+ sales)">
          <div className="h-56">{pctChart(bottomCustomers, "GP %", "#7dd3fc", "customer")}</div>
        </ChartContainer>
      </div>
    </div>
  );
}
