"use client";
import { useEffect, useMemo, useState } from "react";
import KPICard from "../../components/KPICard";
import ChartContainer from "../../components/ChartContainer";
import Drillable from "../../components/Drillable";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const YEAR_COLORS = ["#6d2b78", "#22c55e", "#c2185b", "#3b82f6"];

function compactMoney(n: number) {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return "$" + (n / 1_000_000).toFixed(1) + "M";
  if (abs >= 1_000) return "$" + (n / 1_000).toFixed(1) + "K";
  return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function YoYMetric({
  title,
  currentLabel,
  previousLabel,
  currentValue,
  previousValue,
  format,
  trend,
  trendUp,
  currentPeriod,
  previousPeriod,
}: {
  title: string;
  currentLabel: string;
  previousLabel: string;
  currentValue: number;
  previousValue: number;
  format: (n: number) => string;
  trend?: string;
  trendUp?: boolean;
  currentPeriod: string;
  previousPeriod: string;
}) {
  const max = Math.max(currentValue, previousValue, 1);
  return (
    <div className="flex-1 min-w-0">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-sm text-white font-medium">{title}</p>
        <p className={`text-xs font-medium ${trendUp ? "text-green-400" : "text-red-400"}`}>
          {trendUp ? "→" : "↓"} {trend || "N/A"}
        </p>
      </div>
      <Drillable
        className="flex items-center gap-2 mb-1.5"
        drilldown={{ metric: "invoices", year: previousLabel, period: previousPeriod }}
      >
        <span className="w-10 text-[10px] text-m-text-muted shrink-0">{previousLabel}</span>
        <div className="flex-1 h-5 bg-[#1a1024] rounded overflow-hidden">
          <div
            className="h-full rounded bg-[#6d2b78]"
            style={{ width: `${Math.max((previousValue / max) * 100, previousValue > 0 ? 2 : 0)}%` }}
          />
        </div>
        <span className="w-16 text-right text-[11px] text-m-text-muted tabular-nums">{format(previousValue)}</span>
      </Drillable>
      <Drillable
        className="flex items-center gap-2"
        drilldown={{ metric: "invoices", year: currentLabel, period: currentPeriod }}
      >
        <span className="w-10 text-[10px] text-white shrink-0">{currentLabel}</span>
        <div className="flex-1 h-5 bg-[#1a1024] rounded overflow-hidden">
          <div
            className="h-full rounded bg-[#c2185b]"
            style={{ width: `${Math.max((currentValue / max) * 100, currentValue > 0 ? 2 : 0)}%` }}
          />
        </div>
        <span className="w-16 text-right text-[11px] text-white tabular-nums">{format(currentValue)}</span>
      </Drillable>
    </div>
  );
}

export default function InvoiceDetail() {
  const { year, month, suffix } = useInvoiceQuery();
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

  const fmt = (n: number) =>
    n != null ? "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2 }) : "$0.00";

  const monthly = data?.monthlyRevenue || [];
  const compare = useMemo(() => {
    const rows = monthly.map((row: any) => {
      const [y, m] = String(row.month).split("-");
      return { year: y, monthKey: m, period: row.month, revenue: Number(row.revenue) || 0, invoices: Number(row.invoices) || 0 };
    });
    const years = [...new Set(rows.map((r: any) => r.year))].sort() as string[];
    const maxVal = Math.max(...rows.map((r: any) => r.revenue), 1);
    const groups = MONTH_LABELS.map((label, i) => {
      const monthKey = String(i + 1).padStart(2, "0");
      const byYear: Record<string, { revenue: number; invoices: number; period: string }> = {};
      rows
        .filter((r: any) => r.monthKey === monthKey)
        .forEach((r: any) => {
          byYear[r.year] = { revenue: r.revenue, invoices: r.invoices, period: r.period };
        });
      return { label, monthKey, byYear };
    }).filter((g) => years.some((y) => g.byYear[y]));
    return { years, maxVal, groups, sequential: rows };
  }, [monthly]);

  if (loading)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );

  if (error)
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Invoice Detail</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  const currentYear = String(data?.compareYear || "");
  const previousYear = String(data?.previousYear || "");

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Invoice Detail</h1>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <KPICard title="Revenue" value={fmt(data?.totalRevenue)} drilldown={{ metric: "totalRevenue" }} />
        <KPICard title="Invoices" value={data?.invoiceCount?.toLocaleString() || "0"} drilldown={{ metric: "invoiceCount" }} />
        <KPICard title="Avg Value" value={fmt(data?.avgInvoiceValue)} drilldown={{ metric: "avgInvoiceValue" }} />
        <KPICard title="GP %" value={data?.grossProfitPct ? data.grossProfitPct + "%" : "0%"} drilldown={{ metric: "grossProfit" }} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="Invoice Forecast">
          <div className="h-64 overflow-x-auto">
            <div className="h-full flex items-end gap-1 px-4 min-w-max">
              {monthly.map((m: any, i: number) => {
                const maxVal = Math.max(...monthly.map((x: any) => x.revenue || 0), 1);
                return (
                  <Drillable key={i} className="w-6 shrink-0 flex flex-col items-center" drilldown={{ metric: "invoices", period: m.month }}>
                    <div
                      className="w-full bg-m-accent rounded-t"
                      style={{ height: `${maxVal > 0 ? (m.revenue / maxVal) * 200 : 0}px` }}
                      title={`${m.month}: ${fmt(m.revenue)}`}
                    ></div>
                    <span className="text-[10px] text-m-text-muted mt-1">{String(m.month).slice(2)}</span>
                  </Drillable>
                );
              })}
            </div>
          </div>
        </ChartContainer>
        <ChartContainer title="Key Metrics Over Time">
          <div className="flex flex-col gap-5 px-1">
            <div className="flex flex-col sm:flex-row gap-6">
              <YoYMetric
                title="Revenue"
                currentLabel={currentYear}
                previousLabel={previousYear}
                currentValue={Number(data?.currentRevenue) || 0}
                previousValue={Number(data?.previousRevenue) || 0}
                format={compactMoney}
                trend={data?.revenueTrend}
                trendUp={data?.revenueTrendUp}
                currentPeriod={data?.currentPeriod || currentYear}
                previousPeriod={data?.previousPeriod || previousYear}
              />
              <YoYMetric
                title="Invoices"
                currentLabel={currentYear}
                previousLabel={previousYear}
                currentValue={Number(data?.currentInvoices) || 0}
                previousValue={Number(data?.previousInvoices) || 0}
                format={(n) => n.toLocaleString("en-US")}
                trend={data?.invoiceTrend}
                trendUp={data?.invoiceTrendUp}
                currentPeriod={data?.currentPeriod || currentYear}
                previousPeriod={data?.previousPeriod || previousYear}
              />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-m-text-muted mb-2">Monthly revenue</p>
              <div className="h-20 overflow-x-auto">
                <div className="h-full flex items-end gap-px min-w-max">
                  {monthly.map((m: any, i: number) => {
                    const maxVal = Math.max(...monthly.map((x: any) => x.revenue || 0), 1);
                    return (
                      <Drillable
                        key={i}
                        className="w-2.5 shrink-0 flex flex-col justify-end h-full"
                        drilldown={{ metric: "invoices", period: m.month }}
                      >
                        <div
                          className="w-full bg-[#c2185b]/80 rounded-t"
                          style={{ height: `${(m.revenue / maxVal) * 100}%` }}
                          title={`${m.month}: ${fmt(m.revenue)} · ${(m.invoices || 0).toLocaleString()} invoices`}
                        />
                      </Drillable>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </ChartContainer>
      </div>
      <ChartContainer title="Month-to-Month Comparison">
        {compare.groups.length === 0 ? (
          <p className="text-sm text-m-text-muted px-4">No monthly invoice data for this filter.</p>
        ) : compare.years.length > 1 ? (
          <>
            <div className="flex flex-wrap gap-3 px-4 mb-3">
              {compare.years.map((y, i) => (
                <span key={y} className="flex items-center gap-1.5 text-xs text-m-text-muted">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: YEAR_COLORS[i % YEAR_COLORS.length] }} />
                  {y}
                </span>
              ))}
            </div>
            <div className="h-72 overflow-x-auto">
              <div className="h-full flex items-end gap-3 px-4 min-w-max">
                {compare.groups.map((group) => (
                  <div key={group.monthKey} className="flex flex-col items-center shrink-0">
                    <div className="flex items-end gap-0.5 h-[200px]">
                      {compare.years.map((y, i) => {
                        const point = group.byYear[y];
                        const revenue = point?.revenue || 0;
                        return (
                          <Drillable
                            key={y}
                            className="w-4 h-full flex items-end"
                            drilldown={{ metric: "invoices", year: y, period: point?.period || `${y}-${group.monthKey}` }}
                          >
                            <div
                              className="w-full rounded-t"
                              style={{
                                height: `${(revenue / compare.maxVal) * 200}px`,
                                background: YEAR_COLORS[i % YEAR_COLORS.length],
                                opacity: point ? 1 : 0.15,
                              }}
                              title={
                                point
                                  ? `${group.label} ${y}: ${fmt(revenue)} · ${point.invoices.toLocaleString()} invoices`
                                  : `${group.label} ${y}: no invoices`
                              }
                            />
                          </Drillable>
                        );
                      })}
                    </div>
                    <span className="text-[10px] text-m-text-muted mt-2">{group.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="h-72 overflow-x-auto">
            <div className="h-full flex items-end gap-1 px-4 min-w-max">
              {compare.sequential.map((row: any, i: number) => {
                const prev = compare.sequential[i - 1];
                const mom = prev && prev.revenue > 0 ? ((row.revenue - prev.revenue) / prev.revenue) * 100 : null;
                const up = mom != null && mom >= 0;
                return (
                  <Drillable
                    key={row.period}
                    className="w-7 shrink-0 flex flex-col items-center"
                    drilldown={{ metric: "invoices", period: row.period }}
                  >
                    <div
                      className={`w-full rounded-t ${mom == null ? "bg-m-accent" : up ? "bg-green-500/80" : "bg-red-500/80"}`}
                      style={{ height: `${(row.revenue / compare.maxVal) * 200}px` }}
                      title={`${row.period}: ${fmt(row.revenue)}${mom == null ? "" : ` · ${up ? "+" : ""}${mom.toFixed(1)}% vs prior month`}`}
                    />
                    <span className="text-[10px] text-m-text-muted mt-1">{String(row.period).slice(5)}</span>
                    <span className={`text-[9px] ${mom == null ? "text-m-text-muted" : up ? "text-green-400" : "text-red-400"}`}>
                      {mom == null ? "—" : `${up ? "+" : ""}${Math.round(mom)}%`}
                    </span>
                  </Drillable>
                );
              })}
            </div>
          </div>
        )}
      </ChartContainer>
    </div>
  );
}
