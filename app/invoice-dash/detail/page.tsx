"use client";
import { useEffect, useMemo, useState } from "react";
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
import { DashPageSkeleton } from "../../components/DashLoadStates";
import KPICard from "../../components/KPICard";
import ChartContainer from "../../components/ChartContainer";
import { UiError } from "../../components/UiStates";
import { useDrillMenu } from "../../components/ContextMenu";
import ResponsiveBarStrip from "../../components/charts/ResponsiveBarStrip";
import { useChartDensity } from "../../components/charts/useContainerWidth";
import { formatMoneyCompact, formatMoneyExact, formatMonth } from "../../lib/format/display";
import { formatLevelPct } from "../../lib/formatSigned";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const YEAR_COLORS = ["#6d2b78", "#22c55e", "#c2185b", "#3b82f6"];
const TICK = { fill: "#9e8fb8", fontSize: 11 };

function compactMoney(n: number) {
  return formatMoneyCompact(n, "$0");
}

function exactMoney(n: unknown) {
  return formatMoneyExact(n, "signed", "$0.00");
}

function uniqueYears(rows: { year: string }[]) {
  const years: string[] = [];
  rows.forEach((row) => {
    if (years.indexOf(row.year) === -1) years.push(row.year);
  });
  years.sort();
  return years;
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
  return <div ref={ref} className={className || "h-64 min-w-0 overflow-hidden"}>{children(tickInterval(count))}</div>;
}

function MetricsTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{label}</p>
      {payload.map((entry: any) => (
        <p key={entry.dataKey} style={{ color: entry.color }}>
          {entry.name}: {entry.dataKey === "invoices" ? Number(entry.value || 0).toLocaleString("en-US") : compactMoney(Number(entry.value || 0))}
        </p>
      ))}
    </div>
  );
}

export default function InvoiceDetail() {
  const { year, month, suffix } = useInvoiceQuery();
  const { go } = useDrillMenu();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/kpis${suffix}`)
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
  }, [year, month, suffix]);

  const monthly = data?.monthlyRevenue || [];
  const timeSeries = useMemo(
    () =>
      monthly.map((row: any) => ({
        label: formatMonth(row.month),
        period: row.month,
        revenue: Number(row.revenue) || 0,
        invoices: Number(row.invoices) || 0,
      })),
    [monthly]
  );
  const compare = useMemo(() => {
    const rows = monthly.map((row: any) => {
      const parts = String(row.month).split("-");
      return {
        year: parts[0],
        monthKey: parts[1],
        period: row.month,
        revenue: Number(row.revenue) || 0,
        invoices: Number(row.invoices) || 0,
      };
    });
    const years = uniqueYears(rows);
    const groups = MONTH_LABELS.map((label, i) => {
      const monthKey = String(i + 1).padStart(2, "0");
      const point: any = { month: label, monthKey };
      let hasValue = false;
      years.forEach((y) => {
        const match = rows.filter((r: any) => r.year === y && r.monthKey === monthKey)[0];
        if (match) {
          hasValue = true;
          point[y] = match.revenue;
          point[y + "Period"] = match.period;
          point[y + "Invoices"] = match.invoices;
        } else {
          point[y] = 0;
        }
      });
      return hasValue ? point : null;
    }).filter(Boolean);
    return { years, groups, sequential: rows };
  }, [monthly]);

  if (loading)
    return <DashPageSkeleton title="Invoice Detail" kpis={4} charts={2} />;

  if (error)
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Invoice Detail</h1>
        <UiError error={error} />
      </div>
    );

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Invoice Detail</h1>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <KPICard title="Revenue" value={compactMoney(data?.totalRevenue)} exactValue={exactMoney(data?.totalRevenue)} drilldown={{ metric: "totalRevenue" }} />
        <KPICard title="Invoices" value={data?.invoiceCount?.toLocaleString() || "0"} drilldown={{ metric: "invoiceCount" }} />
        <KPICard title="Avg Value" value={compactMoney(data?.avgInvoiceValue)} exactValue={exactMoney(data?.avgInvoiceValue)} drilldown={{ metric: "avgInvoiceValue" }} />
        <KPICard title="GP %" value={formatLevelPct(data?.grossProfitPct, true)} drilldown={{ metric: "grossProfit" }} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Invoice Forecast">
          <ResponsiveBarStrip
            colorClass="bg-m-accent"
            empty="No monthly invoice data for this filter."
            items={monthly.map(function (m: any, i: number) {
              const revenue = Number(m.revenue) || 0;
              return {
                key: String(m.month || i),
                label: formatMonth(m.month),
                value: revenue,
                title: formatMonth(m.month) + " · " + exactMoney(revenue),
                drilldown: { metric: "invoices", period: m.month },
              };
            })}
          />
        </ChartContainer>
        <ChartContainer title="Key Metrics Over Time">
          <div className="flex gap-3 px-2 mb-2 text-xs">
            <span
              className={
                data?.revenueTrendUp === true
                  ? "text-green-400"
                  : data?.revenueTrendUp === false
                    ? "text-red-400"
                    : "text-m-text-muted"
              }
              title={data?.revenueTrendTitle}
            >
              Revenue {data?.revenueTrend || "N/A"}
            </span>
            <span
              className={
                data?.invoiceTrendUp === true
                  ? "text-green-400"
                  : data?.invoiceTrendUp === false
                    ? "text-red-400"
                    : "text-m-text-muted"
              }
              title={data?.invoiceTrendTitle}
            >
              Invoices {data?.invoiceTrend || "N/A"}
            </span>
            <span className="text-m-text-muted ml-auto">Click a month for raw invoices</span>
          </div>
          {timeSeries.length === 0 ? (
            <p className="text-sm text-m-text-muted px-4">No monthly invoice data for this filter.</p>
          ) : (
            <DensityFrame count={timeSeries.length}>
              {(interval) => (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={timeSeries}
                    onClick={(e: any) => {
                      const period = e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload && e.activePayload[0].payload.period;
                      if (period) go({ metric: "invoices", period });
                    }}
                  >
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={TICK} interval={interval} />
                    <YAxis yAxisId="rev" tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} width={56} />
                    <YAxis yAxisId="inv" orientation="right" tick={TICK} width={44} />
                    <Tooltip content={<MetricsTooltip />} />
                    <Legend wrapperStyle={{ color: "#9e8fb8", fontSize: 12 }} />
                    <Bar yAxisId="rev" dataKey="revenue" name="Revenue" fill="#c2185b" radius={[3, 3, 0, 0]} cursor="pointer" />
                    <Line yAxisId="inv" type="monotone" dataKey="invoices" name="Invoices" stroke="#22c55e" strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </DensityFrame>
          )}
        </ChartContainer>
      </div>
      <ChartContainer title="Month-to-Month Comparison">
        {compare.groups.length === 0 ? (
          <p className="text-sm text-m-text-muted px-4">No monthly invoice data for this filter.</p>
        ) : (
          <DensityFrame count={compare.groups.length} className="h-72 min-w-0 overflow-hidden">
            {(interval) => (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={compare.groups}
                onClick={(e: any) => {
                  const payload = e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload;
                  const dataKey = e && e.activePayload && e.activePayload[0] && e.activePayload[0].dataKey;
                  if (!payload || !dataKey) return;
                  const period = payload[dataKey + "Period"] || payload.period;
                  if (period) go({ metric: "invoices", year: String(dataKey), period });
                }}
              >
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis dataKey="month" tick={TICK} interval={interval} />
                <YAxis tick={TICK} tickFormatter={(v) => compactMoney(Number(v))} width={56} />
                <Tooltip
                  formatter={(value: any, name: any, props: any) => {
                    const invoices = props && props.payload ? props.payload[String(name) + "Invoices"] : null;
                    return [compactMoney(Number(value || 0)) + (invoices != null ? " · " + Number(invoices).toLocaleString("en-US") + " inv" : ""), String(name)];
                  }}
                  contentStyle={{ background: "#1a1024", border: "1px solid #3d2b5e", fontSize: 12 }}
                  labelStyle={{ color: "#fff" }}
                />
                <Legend wrapperStyle={{ color: "#9e8fb8", fontSize: 12 }} />
                {compare.years.map((y, i) => (
                  <Bar key={y} dataKey={y} name={y} fill={YEAR_COLORS[i % YEAR_COLORS.length]} radius={[3, 3, 0, 0]} cursor="pointer" />
                ))}
              </BarChart>
            </ResponsiveContainer>
            )}
          </DensityFrame>
        )}
      </ChartContainer>
    </div>
  );
}
