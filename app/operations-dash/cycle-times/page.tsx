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
import { compactCount, clip } from "../../components/OpenOrderControls";
import { useOpsQuery } from "../../lib/useOpsQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function typicalLabel(avg: number) {
  if (!(avg > 0.05)) return "Same day";
  const rounded = Math.round(avg * 10) / 10;
  return rounded.toFixed(1) + " days";
}

function pct(part: number, whole: number) {
  if (!(whole > 0)) return "—";
  return Math.round((part / whole) * 100) + "%";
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
  const datedN = Number(kpis.datedN || 0);
  const typicalN = Number(kpis.typicalN || 0);
  const sameDayN = Number(kpis.sameDayN || 0);
  const typicalAvg = Number(kpis.typicalAvg || 0);
  const largest = (data?.largest || []).filter((row: any) => Number(row.days || 0) > 0);
  const buckets = [
    { label: "Same day", value: sameDayN },
    { label: "1–3 days", value: Number(kpis.d1to3 || 0) },
    { label: "4–7 days", value: Number(kpis.d4to7 || 0) },
    { label: "8–30 days", value: Number(kpis.d8to30 || 0) },
    { label: "Over 30", value: Number(kpis.outlierN || 0) },
  ];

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
        <ChartContainer title="Order to ship">
          {!datedN ? (
            <p className="text-sm text-m-text-muted">No invoices with a parsed ship or post date for this filter.</p>
          ) : (
            <div>
              <p className="text-4xl font-bold text-white leading-none">{typicalLabel(typicalAvg)}</p>
              <p className="text-sm text-m-text-muted mt-2">
                Typical cycle across {compactCount(typicalN)} invoices of 30 days or less
                {sameDayN ? " · " + pct(sameDayN, datedN) + " same day" : ""}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-5">
                {buckets.map((bucket) => (
                  <div key={bucket.label} className="rounded-md border border-m-border bg-m-dark/40 px-2 py-2">
                    <p className="text-[10px] uppercase tracking-wide text-m-text-muted">{bucket.label}</p>
                    <p className="text-lg font-semibold text-white leading-tight">{compactCount(bucket.value)}</p>
                    <p className="text-[10px] text-m-text-muted">{pct(bucket.value, datedN)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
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
        <ChartContainer title="Longest cycles (30 days or less)">
          {!largest.length ? (
            <p className="text-sm text-m-text-muted">
              {sameDayN
                ? compactCount(sameDayN) + " invoices shipped the same day as invoice/post. None in this window took 1–30 days."
                : "No invoices with a 1–30 day cycle for this filter."}
            </p>
          ) : (
            <div>
              <p className="text-[10px] text-m-text-muted mb-2">Longest invoice-to-ship/post times still inside 30 days.</p>
              <div className="h-48 mb-3">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={largest.slice().reverse()}
                    layout="vertical"
                    margin={{ top: 4, right: 36, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis type="number" tick={TICK} domain={[0, 30]} />
                    <YAxis type="category" dataKey="orderNum" tick={TICK} width={72} interval={0} />
                    <Tooltip
                      formatter={(v: any) => [Number(v || 0).toFixed(0) + " days", "Cycle"]}
                      labelFormatter={(_, payload: any) => {
                        const row = payload && payload[0] && payload[0].payload;
                        if (!row) return "";
                        return row.orderNum + " · " + clip(String(row.customer || ""), 40);
                      }}
                    />
                    <Bar dataKey="days" name="Days" fill="#7dd3fc" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <DataTable
                pageSize={8}
                columns={[
                  { key: "orderNum", label: "Invoice #" },
                  { key: "customer", label: "Customer", format: (v) => clip(String(v || ""), 28) },
                  { key: "warehouse", label: "Warehouse" },
                  { key: "days", label: "Days", format: (v) => Number(v || 0).toFixed(0) },
                ]}
                data={largest}
              />
            </div>
          )}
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
                { key: "customer", label: "Customer", format: (v) => clip(String(v || ""), 28) },
                { key: "warehouse", label: "Warehouse" },
                { key: "days", label: "Cycle days", format: (v) => Number(v || 0).toFixed(0) },
              ]}
              data={data.outliers}
            />
          )}
        </ChartContainer>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
        <KPICard title="Invoices with ship/post date" value={compactCount(datedN)} subtitle="Used for cycle time" />
        <KPICard title="Typical invoices" value={compactCount(typicalN)} subtitle="Cycle ≤ 30 days" />
        <KPICard title="Outliers" value={compactCount(kpis.outlierN || 0)} subtitle="Cycle > 30 days" />
      </div>
    </div>
  );
}
