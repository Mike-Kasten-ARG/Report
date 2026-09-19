"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CardError } from "../../components/chrome";
import { ChartSkeleton, DataTimestamp, KpiSkeletonGrid } from "../../components/DashLoadStates";
import KPICard from "../../components/KPICard";
import ChartContainer from "../../components/ChartContainer";
import Drillable from "../../components/Drillable";
import { useDrillMenu } from "../../components/ContextMenu";
import { formatMoneyCompact, formatMoneyExact, formatMonth, formatNumber } from "../../lib/format/display";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function compactMoney(n: number) {
  return formatMoneyCompact(n, "$0");
}

function SalesmanTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.salesman}</p>
      <p className="text-m-accent">Sales: {compactMoney(Number(row.total) || 0)}</p>
      <p className="text-m-text-muted">Invoices: {formatNumber(row.count || 0)}</p>
      <p className="text-m-text-muted">Avg: {compactMoney(Number(row.avg) || 0)}</p>
    </div>
  );
}

export default function InvoiceOverview() {
  const { year, month, suffix, hrefSuffix } = useInvoiceQuery();
  const { go } = useDrillMenu();
  const [kpis, setKpis] = useState<any>(null);
  const [sales, setSales] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    setSales([]);
    fetch(`/api/kpis${suffix}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((k) => {
        if (ac.signal.aborted) return null;
        if (k?.error) {
          setError(k.error);
          setKpis(null);
          setLoading(false);
          return null;
        }
        setKpis(k);
        setLoading(false);
        return fetch(`/api/sales${suffix}`, { signal: ac.signal }).then((r) => r.json());
      })
      .then((s) => {
        if (ac.signal.aborted || s == null) return;
        if (s?.error) {
          setSales([]);
          return;
        }
        setSales(Array.isArray(s) ? s : s.data || []);
      })
      .catch((err) => {
        if (err && err.name === "AbortError") return;
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
    return () => ac.abort();
  }, [year, month, suffix]);

  const fmt = (n: number) => formatMoneyExact(n, "signed", "$0.00");

  if (error && !kpis)
    return (
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-kpi-primary mb-6">Invoice Dashboard</h1>
        <CardError error={error} />
      </div>
    );

  if (loading && !kpis)
    return (
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-kpi-primary mb-6">Invoice Dashboard</h1>
        <p className="text-sm text-m-text-muted mb-4" role="status">
          Reading the books… KPIs first.
        </p>
        <KpiSkeletonGrid count={5} colsClass="grid-cols-1 md:grid-cols-2 lg:grid-cols-5" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          <ChartSkeleton />
          <ChartSkeleton />
        </div>
        <ChartSkeleton />
      </div>
    );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-semibold tracking-tight text-kpi-primary">Invoice Dashboard</h1>
        <Link href={"/invoice-dash/variance" + hrefSuffix} className="text-sm text-drill hover:text-white">
          Salesman &amp; customer variance
        </Link>
      </div>
      <DataTimestamp asOf={kpis?.asOf || kpis?.windows?.asOf} extra="Invoice books follow sidebar year / month" />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard title="Total Revenue" value={fmt(kpis?.totalRevenue)} trend={kpis?.revenueTrend} trendUp={kpis?.revenueTrendUp} drilldown={{ metric: "totalRevenue" }} tone="primary" />
        <KPICard title="Invoice Count" value={formatNumber(kpis?.invoiceCount, { empty: "0" })} trend={kpis?.invoiceTrend} trendUp={kpis?.invoiceTrendUp} drilldown={{ metric: "invoiceCount" }} />
        <KPICard title="Avg Invoice Value" value={fmt(kpis?.avgInvoiceValue)} drilldown={{ metric: "avgInvoiceValue" }} />
        <KPICard title="Active Customers" value={formatNumber(kpis?.activeCustomers, { empty: "0" })} drilldown={{ metric: "activeCustomers" }} />
        <KPICard title="Gross Profit %" value={kpis?.grossProfitPct ? kpis.grossProfitPct + "%" : "0%"} drilldown={{ metric: "grossProfit" }} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Sales Trend by Salesman">
          <div className="h-64 flex items-end gap-2 px-4">
            {sales.slice(0, 10).map((s: any, i: number) => (
              <Drillable key={i} className="flex-1 flex flex-col items-center" drilldown={{ metric: "invoices", salesman: s.salesman || s.label }}>
                <div className="w-full bg-m-accent rounded-t" style={{ height: `${Math.min((s.total / (sales[0]?.total || 1)) * 200, 200)}px` }}></div>
                <span className="text-xs text-m-text-muted mt-2 truncate w-full text-center">{s.salesman || s.label}</span>
                <span className="text-xs text-white">{fmt(s.total)}</span>
              </Drillable>
            ))}
          </div>
        </ChartContainer>
        <ChartContainer title="Monthly Revenue">
          <div className="h-64 overflow-x-auto">
            <div className="h-full flex items-end gap-1 px-4 min-w-max">
            {[...(kpis?.monthlyRevenue || [])].map((m: any, i: number) => {
              const maxVal = Math.max(...(kpis?.monthlyRevenue || []).map((x: any) => x.revenue || 0), 1);
              return (
                <Drillable key={i} className="w-6 shrink-0 flex flex-col items-center" drilldown={{ metric: "invoices", period: m.month }}>
                  <div className="w-full bg-green-500/70 rounded-t" style={{ height: `${maxVal > 0 ? (m.revenue / maxVal) * 200 : 0}px` }}></div>
                  <span className="text-[10px] text-m-text-muted mt-1">{formatMonth(m.month)}</span>
                </Drillable>
              );
            })}
            </div>
          </div>
        </ChartContainer>
      </div>
      <ChartContainer title="Sales by Salesman">
        <p className="text-[10px] text-m-text-muted px-2 mb-2">Click a bar for raw invoices · hover for count and average</p>
        {sales.length === 0 ? (
          <p className="text-sm text-m-text-muted px-4">No salesman sales for this filter.</p>
        ) : (
          <div style={{ height: Math.max(280, sales.length * 36) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sales.map((s: any) => ({
                  salesman: s.salesman || s.label || "Unknown",
                  total: Number(s.total) || 0,
                  count: Number(s.count) || 0,
                  avg: Number(s.avg) || 0,
                }))}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
                onClick={(e: any) => {
                  const salesman =
                    e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                      ? e.activePayload[0].payload.salesman
                      : "";
                  if (salesman) go({ metric: "invoices", salesman });
                }}
              >
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
                <YAxis type="category" dataKey="salesman" tick={TICK} width={148} interval={0} />
                <Tooltip content={<SalesmanTooltip />} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
                <Bar dataKey="total" name="Sales" fill="#c2185b" radius={[0, 4, 4, 0]} cursor="pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartContainer>
    </div>
  );
}
