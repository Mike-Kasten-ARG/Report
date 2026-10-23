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
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";
import CategoryBarChart from "../../components/charts/CategoryBarChart";
import { useChartDensity } from "../../components/charts/useContainerWidth";
import TenantChartLegend from "../../components/charts/TenantChartLegend";
import { combinedChartFill, combinedCustomerChartLabel, combinedProductChartLabel, withRowTenant } from "../../lib/combinedChartLabel";
import { formatMoney, formatMoneyExact, formatMonth } from "../../lib/format/display";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";
import ProductFilterChip from "../../components/ProductFilterChip";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function compactMoney(n: number) {
  return formatMoney(n, { compact: true, digits: 1, empty: "$0" });
}

function exactMoney(n: unknown) {
  return formatMoneyExact(n, "signed", "$0.00");
}

function pct(n: unknown) {
  const value = Number(n);
  if (n == null || Number.isNaN(value)) return "0.0%";
  return value.toFixed(1) + "%";
}

function TrendTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{label}</p>
      <p className="text-m-accent">Margin: {compactMoney(Number(row.margin) || 0)}</p>
      <p className="text-m-text-muted">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className="text-green-400">GP%: {pct(Number(row.marginPct) || 0)}</p>
    </div>
  );
}

function YoYTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.label}</p>
      <p className="text-m-accent">YTD: {compactMoney(Number(row.current) || 0)}</p>
      <p className="text-[#6d2b78]">LYTD: {compactMoney(Number(row.previous) || 0)}</p>
    </div>
  );
}

function CustomerTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{combinedCustomerChartLabel(row)}</p>
      <p className="text-m-accent">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className="text-green-400">GP$: {compactMoney(Number(row.margin) || 0)}</p>
      <p className="text-m-text-muted">GP%: {pct(Number(row.marginPct) || 0)}</p>
    </div>
  );
}

function ProductTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{combinedProductChartLabel(row)}</p>
      {row.description ? <p className="text-m-text-muted mb-1">{row.description}</p> : null}
      <p className="text-m-accent">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className="text-green-400">GP$: {compactMoney(Number(row.margin) || 0)}</p>
      <p className="text-m-text-muted">GP%: {pct(Number(row.marginPct) || 0)}</p>
    </div>
  );
}

function DropTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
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
  tooltip,
  fill,
  onSelect,
}: {
  rows: any[];
  tooltip: any;
  fill: string;
  onSelect: (row: any) => void;
}) {
  return (
    <>
      <CategoryBarChart
        rows={rows}
        bars={[{ dataKey: "rankValue", name: "GP$", fill: fill }]}
        tickFormatter={compactMoney}
        tooltip={tooltip}
        onSelect={onSelect}
        fillForRow={function (row) {
          return combinedChartFill(row, fill);
        }}
      />
      <TenantChartLegend rows={rows} />
    </>
  );
}

function DensityFrame({
  count,
  className,
  children,
}: {
  count: number;
  className?: string;
  children: (interval: number) => any;
}) {
  const { ref, tickInterval } = useChartDensity();
  return <div ref={ref} className={className || "h-72 min-w-0 overflow-hidden"}>{children(tickInterval(count))}</div>;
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

  if (loading) return <DashPageSkeleton title="Margin Report" kpis={4} charts={2} />;

  if (error)
    return (
      <div>
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <h1 className="text-2xl font-bold text-white">Margin Report</h1>
          <ProductFilterChip />
        </div>
        <UiError error={error} />
      </div>
    );

  const monthly = (data?.monthly || []).map((row: any) => ({
    ...row,
    label: formatMonth(row.month),
    period: row.month,
  }));
  const vsLabel = data?.vsLabel || "LYTD";
  const yoy = [
    { label: "Margin $", current: Number(data?.marginYtd) || 0, previous: Number(data?.marginLytd) || 0 },
    { label: "Sales $", current: Number(data?.salesYtd) || 0, previous: Number(data?.salesLytd) || 0 },
  ];
  const topCustomers = (data?.topCustomers || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: combinedCustomerChartLabel(row),
    rankValue: Number(row.margin) || 0,
  }));
  const bottomCustomers = (data?.bottomCustomers || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: combinedCustomerChartLabel(row),
    rankValue: Number(row.margin) || 0,
  }));
  const topProducts = (data?.topProducts || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: combinedProductChartLabel(row),
    rankValue: Number(row.margin) || 0,
  }));
  const bottomProducts = (data?.bottomProducts || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: combinedProductChartLabel(row),
    rankValue: Number(row.margin) || 0,
  }));
  const attention = (data?.needsAttention || []).slice(0, 12).map((row: any) => ({
    ...row,
    label: (row.kind === "product" ? "SKU · " : "") + (row.name || ""),
    rankValue: Number(row.drop) || 0,
  }));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="text-2xl font-bold text-white">Margin Report</h1>
        <ProductFilterChip />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        <KPICard title="Sales $ YTD" value={compactMoney(data?.salesYtd)} exactValue={exactMoney(data?.salesYtd)} drilldown={{ metric: "totalRevenue" }} />
        <KPICard
          title="Margin $ YTD"
          value={compactMoney(data?.marginYtd)}
          exactValue={exactMoney(data?.marginYtd)}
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
        <KPICard title="Margin $ MTD" value={compactMoney(data?.marginMtd)} exactValue={exactMoney(data?.marginMtd)} drilldown={{ metric: "grossProfit" }} />
        <KPICard title="Margin % MTD" value={pct(data?.marginPctMtd)} drilldown={{ metric: "grossProfit" }} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Monthly margin $ and %">
          {monthly.length === 0 ? (
            <p className="text-sm text-m-text-muted px-4">No monthly margin data for this filter.</p>
          ) : (
            <DensityFrame count={monthly.length}>
              {(interval) => (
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
                  <XAxis dataKey="label" tick={TICK} interval={interval} />
                  <YAxis yAxisId="m" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} width={56} />
                  <YAxis yAxisId="p" orientation="right" tick={TICK} tickFormatter={(v) => Number(v).toFixed(0) + "%"} width={44} />
                  <Tooltip content={<TrendTooltip />} />
                  <Legend wrapperStyle={{ color: "#9e8fb8", fontSize: 12 }} />
                  <Bar yAxisId="m" dataKey="margin" name="Margin $" fill="#c2185b" radius={[3, 3, 0, 0]} cursor="pointer" />
                  <Line yAxisId="p" type="monotone" dataKey="marginPct" name="Margin %" stroke="#22c55e" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
              )}
            </DensityFrame>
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
          tooltip={<CustomerTooltip />}
          fill="#c2185b"
          onSelect={(row) => row.cust && go(withRowTenant({ metric: "invoices", cust: row.cust }, row))}
        />
      </ChartContainer>

      <h2 className="text-2xl font-bold text-white mt-10 mb-6">Bottom Customers</h2>
      <ChartContainer title="Bottom 12 by GP$">
        <RankedBars
          rows={bottomCustomers}
          tooltip={<CustomerTooltip />}
          fill="#c2185b"
          onSelect={(row) => row.cust && go(withRowTenant({ metric: "invoices", cust: row.cust }, row))}
        />
      </ChartContainer>

      <h2 className="text-2xl font-bold text-white mt-10 mb-6">Top Products</h2>
      <ChartContainer title="Top 12 by GP$">
        <RankedBars
          rows={topProducts}
          tooltip={<ProductTooltip />}
          fill="#c2185b"
          onSelect={(row) => row.product && go(withRowTenant({ metric: "lines", product: row.product }, row))}
        />
      </ChartContainer>

      <h2 className="text-2xl font-bold text-white mt-10 mb-6">Bottom Products</h2>
      <ChartContainer title="Bottom 12 by GP$">
        <RankedBars
          rows={bottomProducts}
          tooltip={<ProductTooltip />}
          fill="#c2185b"
          onSelect={(row) => row.product && go(withRowTenant({ metric: "lines", product: row.product }, row))}
        />
      </ChartContainer>

      <h2 className="text-2xl font-bold text-white mt-10 mb-6">Needs attention</h2>
      <ChartContainer title={"Biggest GP$ drops vs " + vsLabel}>
        <RankedBars
          rows={attention}
          tooltip={<DropTooltip />}
          fill="#ef4444"
          onSelect={(row) => {
            if (row.kind === "product" && row.key) go(withRowTenant({ metric: "lines", product: row.key }, row));
            else if (row.key) go(withRowTenant({ metric: "invoices", cust: row.key }, row));
          }}
        />
      </ChartContainer>
    </div>
  );
}
