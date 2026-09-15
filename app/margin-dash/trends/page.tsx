"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import { useDrillMenu } from "../../components/ContextMenu";
import MarginFilters from "../../components/MarginFilters";
import { compactMoney } from "../../components/OpenOrderControls";
import { useMarginQuery } from "../../lib/useMarginQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function pctLabel(pct: any) {
  if (pct == null || !Number.isFinite(Number(pct))) return "—";
  return Number(pct).toFixed(1) + "%";
}

function ptsLabel(pts: any) {
  if (pts == null || !Number.isFinite(Number(pts))) return "—";
  const n = Number(pts);
  return (n >= 0 ? "+" : "") + n.toFixed(1) + " pts";
}

function clip(text: string, n: number) {
  const value = String(text || "");
  if (value.length <= n) return value;
  return value.slice(0, n - 1) + "…";
}

function MoverChart({
  rows,
  emptyLabel,
  onSelect,
}: {
  rows: any[];
  emptyLabel: string;
  onSelect: (row: any) => void;
}) {
  if (!rows.length) {
    return <p className="text-sm text-m-text-muted">{emptyLabel}</p>;
  }
  return (
    <div style={{ height: Math.max(220, rows.length * 36) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
          onClick={(e: any) => {
            const row =
              e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload ? e.activePayload[0].payload : null;
            if (row) onSelect(row);
          }}
        >
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis type="number" tick={TICK} tickFormatter={(v: any) => Number(v).toFixed(1) + " pts"} />
          <YAxis type="category" dataKey="name" tick={TICK} width={128} interval={0} />
          <Tooltip
            formatter={(v: any) => ptsLabel(v)}
            labelFormatter={(_: any, payload: any) =>
              payload && payload[0] && payload[0].payload ? payload[0].payload.fullName : ""
            }
          />
          <Bar dataKey="pts" name="GP% pts" radius={[0, 4, 4, 0]} cursor="pointer">
            {rows.map((row: any, i: number) => (
              <Cell key={i} fill={row.pts >= 0 ? "#22c55e" : "#ef4444"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function MarginTrendsPage() {
  const query = useMarginQuery();
  const { go } = useDrillMenu();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/margin/trends" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Margin Trends</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const monthly = data?.monthly || [];
  const vs = data?.vsLabel || "LYTD";
  const productCooling = (data?.productCooling || []).map((row: any) => ({
    ...row,
    fullName: row.label,
    name: clip(row.label, 16),
  }));
  const customerCooling = (data?.customerCooling || []).map((row: any) => ({
    ...row,
    fullName: row.label,
    name: clip(row.label, 18),
  }));

  const gpBody = !monthly.length ? (
    <p className="text-sm text-m-text-muted">No monthly GP$ for this filter.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis dataKey="yearmonth" tick={TICK} />
        <YAxis tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
        <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
        <Legend />
        <Bar dataKey="gp" name={String(data.compareYear || "This year")} fill="#c2185b" radius={[4, 4, 0, 0]} />
        <Bar dataKey="priorGp" name={String(data.priorYear || "Last year")} fill="#6d2b78" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );

  const pctBody = !monthly.length ? (
    <p className="text-sm text-m-text-muted">No monthly GP% for this filter.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={monthly} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
        <XAxis dataKey="yearmonth" tick={TICK} />
        <YAxis tick={TICK} tickFormatter={(v: any) => Number(v).toFixed(1) + "%"} />
        <Tooltip formatter={(v: any) => pctLabel(v)} />
        <Legend />
        <Line type="monotone" dataKey="gpPct" name={String(data.compareYear || "This year")} stroke="#c2185b" dot={false} />
        <Line type="monotone" dataKey="priorGpPct" name={String(data.priorYear || "Last year")} stroke="#7dd3fc" dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Margin Trends</h1>
        <MarginFilters
          customers={catalogs.customers || []}
          products={catalogs.products || []}
          customer={query.customer}
          product={query.product}
        />
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        Monthly GP$ and GP% vs the same month last year. Cooling lists are GP% point drops vs {vs} on accounts/SKUs with
        at least $1,000 of current sales.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title="GP $ vs prior year">
          <div className="h-72">{gpBody}</div>
        </ChartContainer>
        <ChartContainer title="GP % vs prior year">
          <div className="h-72">{pctBody}</div>
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartContainer title="Products cooling (GP% pts)">
          <p className="text-[10px] text-m-text-muted mb-2">Largest point drops vs {vs}. Click for invoice lines.</p>
          <MoverChart
            rows={productCooling}
            emptyLabel={"No GP% drops vs " + vs + " at $1,000+ sales."}
            onSelect={(row) => row.fullName && go({ metric: "lines", product: String(row.fullName) })}
          />
        </ChartContainer>
        <ChartContainer title="Customers cooling (GP% pts)">
          <p className="text-[10px] text-m-text-muted mb-2">Largest point drops vs {vs}. Click for invoices.</p>
          <MoverChart
            rows={customerCooling}
            emptyLabel={"No GP% drops vs " + vs + " at $1,000+ sales."}
            onSelect={(row) => {
              if (!row.fullName) return;
              go({ metric: "invoices", cust: String(row.cust || ""), customer: String(row.fullName) });
            }}
          />
        </ChartContainer>
      </div>
    </div>
  );
}
