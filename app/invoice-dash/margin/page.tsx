"use client";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import KPICard from "../../components/KPICard";
import ChartContainer from "../../components/ChartContainer";
import { useDrillMenu } from "../../components/ContextMenu";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function compactMoney(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(1) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function money(n: unknown) {
  if (n == null || n === "") return "$0.00";
  const value = Number(n);
  if (Number.isNaN(value)) return "$0.00";
  return "$" + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pct(n: unknown) {
  const value = Number(n);
  if (n == null || Number.isNaN(value)) return "0.0%";
  return value.toFixed(1) + "%";
}

function clip(text: string, n: number) {
  const value = String(text || "");
  if (value.length <= n) return value;
  return value.slice(0, n - 1) + "…";
}

function TrendTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{label}</p>
      <p className="text-[#c2185b]">Margin: {compactMoney(Number(row.margin) || 0)}</p>
      <p className="text-m-text-muted">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className="text-green-400">GP%: {pct(Number(row.marginPct) || 0)}</p>
    </div>
  );
}

function YoYTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.label}</p>
      <p className="text-[#c2185b]">YTD: {compactMoney(Number(row.current) || 0)}</p>
      <p className="text-[#6d2b78]">LYTD: {compactMoney(Number(row.previous) || 0)}</p>
    </div>
  );
}

function CustomerTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.name}</p>
      <p className="text-[#c2185b]">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className="text-green-400">GP$: {compactMoney(Number(row.margin) || 0)}</p>
      <p className="text-m-text-muted">GP%: {pct(Number(row.marginPct) || 0)}</p>
    </div>
  );
}

function ProductTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.product}</p>
      {row.description ? <p className="text-m-text-muted mb-1">{row.description}</p> : null}
      <p className="text-[#c2185b]">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className="text-green-400">GP$: {compactMoney(Number(row.margin) || 0)}</p>
      <p className="text-m-text-muted">GP%: {pct(Number(row.marginPct) || 0)}</p>
    </div>
  );
}

function DropTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.name}</p>
      <p className="text-m-text-muted mb-1">{row.kind === "product" ? "Product" : "Customer"}</p>
      <p className="text-red-400">Drop: {compactMoney(Number(row.drop) || 0)}</p>
      <p className="text-green-400">YTD GP$: {compactMoney(Number(row.margin) || 0)}</p>
      <p className="text-m-text-muted">LY GP$: {compactMoney(Number(row.marginLy) || 0)}</p>
      <p className="text-m-text-muted">GP%: {pct(Number(row.marginPct) || 0)}</p>
    </div>
  );
}

function RankedBars({
  rows,
  yWidth,
  tooltip,
  fill,
  onSelect,
}: {
  rows: any[];
  yWidth: number;
  tooltip: any;
  fill: string;
  onSelect: (row: any) => void;
}) {
  if (!rows.length) return <p className="text-sm text-m-text-muted px-1">No rows for this filter.</p>;
  return (
    <div style={{ height: Math.max(280, rows.length * 36) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
          onClick={(e: any) => {
            const row = e && e.activePayload && e.activePayload[0] ? e.activePayload[0].payload : null;
            if (row) onSelect(row);
          }}
        >
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis type="number" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} />
          <YAxis type="category" dataKey="label" tick={TICK} width={yWidth} interval={0} />
          <Tooltip content={tooltip} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
          <Bar dataKey="rankValue" name="GP$" fill={fill} radius={[0, 4, 4, 0]} cursor="pointer" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function InvoiceMargin() {
  const { year, month, suffix } = useInvoiceQuery();
  const { go } = useDrillMenu();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/invoice/margin" + suffix)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) {
          setError(d.error);
          setData(null);
        } else {
          setData(d);
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [year, month, suffix]);

  if (loading)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );

  if (error)
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Margin Report</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  const monthly = (data?.monthly || []).map((row: any) => ({
    ...row,
    label: String(row.month || "").slice(2),
    period: row.month,
  }));
  const vsLabel = data?.vsLabel || "LYTD";
  const yoy = [
    { label: "Margin $", current: Number(data?.marginYtd) || 0, previous: Number(data?.marginLytd) || 0 },
    { label: "Sales $", current: Number(data?.salesYtd) || 0, previous: Number(data?.salesLytd) || 0 },
  ];
  const topCustomers = (data?.topCustomers || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: clip(row.name, 22),
    rankValue: Number(row.margin) || 0,
  }));
  const bottomCustomers = (data?.bottomCustomers || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: clip(row.name, 22),
    rankValue: Number(row.margin) || 0,
  }));
  const topProducts = (data?.topProducts || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: clip(row.product, 14),
    rankValue: Number(row.margin) || 0,
  }));
  const bottomProducts = (data?.bottomProducts || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: clip(row.product, 14),
    rankValue: Number(row.margin) || 0,
  }));
  const attention = (data?.needsAttention || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: clip((row.kind === "product" ? "SKU · " : "") + (row.name || ""), 22),
    rankValue: Number(row.drop) || 0,
  }));

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Margin Report</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard title="Sales $ YTD" value={money(data?.salesYtd)} drilldown={{ metric: "totalRevenue" }} />
        <KPICard
          title="Margin $ YTD"
          value={money(data?.marginYtd)}
          trend={data?.marginTrend}
          trendUp={data?.marginTrendUp}
          drilldown={{ metric: "grossProfit" }}
        />
        <KPICard
          title="Margin % YTD"
          value={pct(data?.marginPctYtd)}
          trend={data?.marginPctTrend}
          trendUp={data?.marginPctTrendUp}
          drilldown={{ metric: "grossProfit" }}
        />
        <KPICard title="Margin $ MTD" value={money(data?.marginMtd)} drilldown={{ metric: "grossProfit" }} />
        <KPICard title="Margin % MTD" value={pct(data?.marginPctMtd)} drilldown={{ metric: "grossProfit" }} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Monthly margin $ and %">
          {monthly.length === 0 ? (
            <p className="text-sm text-m-text-muted px-4">No monthly margin data for this filter.</p>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={monthly}
                  onClick={(e: any) => {
                    const period =
                      e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                        ? e.activePayload[0].payload.period
                        : "";
                    if (period) go({ metric: "invoices", period: period });
                  }}
                >
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={TICK} interval={Math.max(0, Math.floor(monthly.length / 12) - 1)} />
                  <YAxis yAxisId="m" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} width={56} />
                  <YAxis yAxisId="p" orientation="right" tick={TICK} tickFormatter={(v) => Number(v).toFixed(0) + "%"} width={44} />
                  <Tooltip content={<TrendTooltip />} />
                  <Legend wrapperStyle={{ color: "#9e8fb8", fontSize: 12 }} />
                  <Bar yAxisId="m" dataKey="margin" name="Margin $" fill="#c2185b" radius={[3, 3, 0, 0]} cursor="pointer" />
                  <Line yAxisId="p" type="monotone" dataKey="marginPct" name="Margin %" stroke="#22c55e" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartContainer>
        <ChartContainer title={"YTD vs " + vsLabel}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={yoy} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={TICK} />
                <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} width={56} />
                <Tooltip content={<YoYTooltip />} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
                <Legend wrapperStyle={{ color: "#9e8fb8", fontSize: 12 }} />
                <Bar dataKey="current" name="YTD" fill="#c2185b" radius={[3, 3, 0, 0]} />
                <Bar dataKey="previous" name={vsLabel} fill="#6d2b78" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartContainer>
      </div>

      <h2 className="text-2xl font-bold text-white mb-6">Top Customers</h2>
      <ChartContainer title="Top 12 by GP$">
        <RankedBars
          rows={topCustomers}
          yWidth={168}
          tooltip={<CustomerTooltip />}
          fill="#c2185b"
          onSelect={(row) => row.cust && go({ metric: "invoices", cust: row.cust })}
        />
      </ChartContainer>

      <h2 className="text-2xl font-bold text-white mt-10 mb-6">Bottom Customers</h2>
      <ChartContainer title="Bottom 12 by GP$">
        <RankedBars
          rows={bottomCustomers}
          yWidth={168}
          tooltip={<CustomerTooltip />}
          fill="#c2185b"
          onSelect={(row) => row.cust && go({ metric: "invoices", cust: row.cust })}
        />
      </ChartContainer>

      <h2 className="text-2xl font-bold text-white mt-10 mb-6">Top Products</h2>
      <ChartContainer title="Top 12 by GP$">
        <RankedBars
          rows={topProducts}
          yWidth={118}
          tooltip={<ProductTooltip />}
          fill="#c2185b"
          onSelect={(row) => row.product && go({ metric: "lines", product: row.product })}
        />
      </ChartContainer>

      <h2 className="text-2xl font-bold text-white mt-10 mb-6">Bottom Products</h2>
      <ChartContainer title="Bottom 12 by GP$">
        <RankedBars
          rows={bottomProducts}
          yWidth={118}
          tooltip={<ProductTooltip />}
          fill="#c2185b"
          onSelect={(row) => row.product && go({ metric: "lines", product: row.product })}
        />
      </ChartContainer>

      <h2 className="text-2xl font-bold text-white mt-10 mb-6">Needs attention</h2>
      <ChartContainer title={"Biggest GP$ drops vs " + vsLabel}>
        <RankedBars
          rows={attention}
          yWidth={168}
          tooltip={<DropTooltip />}
          fill="#ef4444"
          onSelect={(row) => {
            if (row.kind === "product" && row.key) go({ metric: "lines", product: row.key });
            else if (row.key) go({ metric: "invoices", cust: row.key });
          }}
        />
      </ChartContainer>
    </div>
  );
}
