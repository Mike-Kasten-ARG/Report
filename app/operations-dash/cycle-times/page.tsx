"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import KPICard from "../../components/KPICard";
import OpsFilters from "../../components/OpsFilters";
import { compactCount } from "../../components/OpenOrderControls";
import { useOpsQuery } from "../../lib/useOpsQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function Gauge({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const r = 72;
  const c = 2 * Math.PI * r;
  const half = c / 2;
  const dash = half * pct;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 120" className="w-full max-w-sm">
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#2d2240" strokeWidth="22" strokeLinecap="round" />
        <path
          d="M20 100 A80 80 0 0 1 180 100"
          fill="none"
          stroke="#60a5fa"
          strokeWidth="22"
          strokeLinecap="round"
          strokeDasharray={dash + " " + half}
        />
        <text x="100" y="96" textAnchor="middle" fill="#ffffff" fontSize="28" fontWeight="700">
          {Number(value || 0).toFixed(2)}
        </text>
        <text x="28" y="118" fill="#9e8fb8" fontSize="11">
          0
        </text>
        <text x="172" y="118" textAnchor="end" fill="#9e8fb8" fontSize="11">
          {Number(max || 0).toFixed(2)}
        </text>
      </svg>
    </div>
  );
}

export default function OpsCycleTimesPage() {
  const query = useOpsQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/ops/cycle-times" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Cycle Times</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const kpis = data?.kpis || {};

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Cycle Times</h1>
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

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <ChartContainer title="Order to Ship Cycle Time (Days)">
          <p className="text-[10px] text-m-text-muted mb-2">
            Typical average excludes ages over 30 days ({compactCount(kpis.typicalN || 0)} invoices).{" "}
            {compactCount(kpis.outlierN || 0)} outliers isolated below.
          </p>
          <Gauge value={kpis.typicalAvg || 0} max={kpis.gaugeMax || 3.3} />
        </ChartContainer>
        <ChartContainer title="Invoice Line Item Count by YearMonth">
          <div className="h-64">
            {!(data?.lines || []).length ? (
              <p className="text-sm text-m-text-muted">No invoice lines for this filter.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.lines} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="yearmonth" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactCount(Number(v))} />
                  <Tooltip />
                  <Line type="monotone" dataKey="lines" name="Lines" stroke="#e5e7eb" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartContainer title="# of Orders by Invoice Cycle Time">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.histogram || []} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={TICK} />
                <YAxis tick={TICK} tickFormatter={(v) => compactCount(Number(v))} />
                <Tooltip />
                <Bar dataKey="value" name="Invoices" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartContainer>
        <ChartContainer title="Largest Shipping Cycle Times (≤ 30 days)">
          <div className="h-72">
            {!(data?.largest || []).length ? (
              <p className="text-sm text-m-text-muted">No typical cycle times.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.largest} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis type="number" tick={TICK} />
                  <YAxis type="category" dataKey="orderNum" tick={TICK} width={90} interval={0} />
                  <Tooltip />
                  <Bar dataKey="days" name="Days" fill="#7dd3fc" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>

      <div className="mt-6">
        <ChartContainer title="Cycle-time outliers (over 30 days)">
          {!(data?.outliers || []).length ? (
            <p className="text-sm text-m-text-muted">No outliers over 30 days.</p>
          ) : (
            <DataTable
              pageSize={8}
              columns={[
                { key: "orderNum", label: "Invoice #" },
                { key: "days", label: "Cycle days", format: (v) => Number(v || 0).toFixed(0) },
              ]}
              data={data.outliers}
            />
          )}
        </ChartContainer>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
        <KPICard title="Typical invoices" value={compactCount(kpis.typicalN || 0)} subtitle="Cycle ≤ 30 days" />
        <KPICard title="Outliers" value={compactCount(kpis.outlierN || 0)} subtitle="Cycle > 30 days, excluded from gauge" />
        <KPICard title="Gauge scale" value={Number(kpis.gaugeMax || 0).toFixed(2)} subtitle="2× typical average (min 3.30)" />
      </div>
    </div>
  );
}
