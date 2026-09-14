"use client";

import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import KPICard from "../../components/KPICard";
import OpsFilters from "../../components/OpsFilters";
import { compactCount } from "../../components/OpenOrderControls";
import { fmtPct } from "../../lib/glFormat";
import { useOpsQuery } from "../../lib/useOpsQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

export default function OpsOverviewPage() {
  const query = useOpsQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/ops/overview" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Fill & Rates</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const catalogs = data?.catalogs || {};
  const label = data?.kpiLabel || "MTD";

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Fill & Rates</h1>
        <OpsFilters
          warehouses={catalogs.warehouses || []}
          writers={catalogs.writers || []}
          yearMonths={catalogs.yearMonths || []}
          warehouse={query.warehouse}
          writer={query.writer}
          yearMonth={query.yearMonth}
        />
      </div>
      <p className="text-[11px] text-m-text-muted mb-6">{data?.ruleNote}</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <KPICard
          title={"Fill Rate " + label}
          value={fmtPct(kpis.fillRate)}
          trend={kpis.fillTrend}
          trendUp={kpis.fillTrendUp}
          subtitle="QTY.SHP ÷ ORIG.ORD.QTY, clamped 0–100%"
        />
        <KPICard
          title={"Backorder Rate " + label}
          value={fmtPct(kpis.backorderRate)}
          trend={kpis.boTrend}
          trendUp={kpis.boTrendUp}
          subtitle="QTY.BO ÷ ORIG.ORD.QTY, clamped 0–100%"
        />
        <KPICard
          title="Avg Order Age"
          value={kpis.avgOrderAge == null ? "—" : Number(kpis.avgOrderAge).toFixed(1)}
          subtitle="Days open on live sales orders (nte_so_h)"
        />
      </div>

      <ChartContainer title="Fill & Back Order Rates">
        <p className="text-[10px] text-m-text-muted mb-2">Y-axis is 0–100%. Power BI’s 400% BO axis is not copied.</p>
        <div className="h-64">
          {!(data?.rates || []).length ? (
            <p className="text-sm text-m-text-muted">No invoice lines for this filter.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.rates} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis dataKey="yearmonth" tick={TICK} />
                <YAxis tick={TICK} domain={[0, 100]} tickFormatter={(v) => v + "%"} />
                <Tooltip formatter={(v: any) => Number(v || 0).toFixed(1) + "%"} />
                <Legend />
                <Line type="monotone" dataKey="fill" name="Fill %" stroke="#60a5fa" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="bo" name="Backorder %" stroke="#c2185b" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </ChartContainer>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mt-6">
        <ChartContainer title="Avg Order Age">
          <p className="text-[10px] text-m-text-muted mb-2">Average days open by order YearMonth on the live SO extract.</p>
          <div className="h-64">
            {!(data?.orderAge || []).length ? (
              <p className="text-sm text-m-text-muted">No open orders for this filter.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.orderAge} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="yearmonth" tick={TICK} />
                  <YAxis tick={TICK} />
                  <Tooltip />
                  <Area type="monotone" dataKey="avgAge" name="Avg age (days)" stroke="#60a5fa" fill="#60a5fa55" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
        <ChartContainer title="Invoices Processed">
          <div className="h-64">
            {!(data?.invoices || []).length ? (
              <p className="text-sm text-m-text-muted">No invoices for this filter.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.invoices} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="yearmonth" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactCount(Number(v))} />
                  <Tooltip />
                  <Area type="monotone" dataKey="invoices" name="Invoices" stroke="#93c5fd" fill="#93c5fd55" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>
    </div>
  );
}
