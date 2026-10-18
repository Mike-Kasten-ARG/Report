"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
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
import OpsFilters from "../../components/OpsFilters";
import { compactCount, clip } from "../../components/OpenOrderControls";
import { useOpsQuery } from "../../lib/useOpsQuery";
import { DashPageSkeleton } from "../../components/DashLoadStates";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

export default function OpsWritersPage() {
  const query = useOpsQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/ops/writers" + query.suffix)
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
    return <DashPageSkeleton title="Writer Productivity" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Writer Productivity</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const orders = (data?.ordersByWriter || []).map((row: any) => ({
    writer: clip(row.tenant ? row.label + " · " + row.tenant : row.label, 22),
    value: row.value,
  }));
  const lines = (data?.linesByWriter || []).map((row: any) => ({
    writer: clip(row.tenant ? row.label + " · " + row.tenant : row.label, 22),
    value: row.value,
  }));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Writer Productivity</h1>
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
        <ChartContainer title="Orders Written by Writer">
          <div style={{ height: Math.max(280, orders.length * 28) }}>
            {!orders.length ? (
              <p className="text-sm text-m-text-muted">No writers for this filter.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={orders} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis type="number" tick={TICK} tickFormatter={(v) => compactCount(Number(v))} />
                  <YAxis type="category" dataKey="writer" tick={TICK} width={130} interval={0} />
                  <Tooltip />
                  <Bar dataKey="value" name="Orders" fill="#7dd3fc" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
        <ChartContainer title="Line Items Written by Writer">
          <div style={{ height: Math.max(280, lines.length * 28) }}>
            {!lines.length ? (
              <p className="text-sm text-m-text-muted">No line items for this filter.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={lines} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis type="number" tick={TICK} tickFormatter={(v) => compactCount(Number(v))} />
                  <YAxis type="category" dataKey="writer" tick={TICK} width={130} interval={0} />
                  <Tooltip />
                  <Bar dataKey="value" name="Lines" fill="#7dd3fc" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartContainer title="Orders & Lines Written by month">
          <div className="h-72">
            {!(data?.monthly || []).length ? (
              <p className="text-sm text-m-text-muted">No monthly writer activity.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.monthly} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="yearmonth" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactCount(Number(v))} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="orders" name="Orders" stroke="#60a5fa" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="lines" name="Lines" stroke="#c2185b" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
        <ChartContainer title="Back Order Rate % by YearMonth">
          <div className="h-72">
            {!(data?.monthly || []).length ? (
              <p className="text-sm text-m-text-muted">No monthly backorder rate.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.monthly} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="yearmonth" tick={TICK} />
                  <YAxis tick={TICK} domain={[0, 100]} tickFormatter={(v) => v + "%"} />
                  <Tooltip formatter={(v: any) => Number(v || 0).toFixed(1) + "%"} />
                  <Line type="monotone" dataKey="bo" name="BO %" stroke="#93c5fd" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>
    </div>
  );
}
