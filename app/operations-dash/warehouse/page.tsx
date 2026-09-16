"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import DataTable from "../../components/DataTable";
import KPICard from "../../components/KPICard";
import OpsFilters from "../../components/OpsFilters";
import { compactQty } from "../../components/OpenOrderControls";
import { fmtPct } from "../../lib/glFormat";
import { useOpsQuery } from "../../lib/useOpsQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

export default function OpsWarehousePage() {
  const query = useOpsQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/ops/warehouse" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Warehouse Readiness</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const kpis = data?.kpis || {};
  const exportHref = "/api/ops/warehouse" + (query.suffix ? query.suffix + "&format=xlsx" : "?format=xlsx");

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Warehouse Readiness</h1>
        <OpsFilters
          warehouses={catalogs.warehouses || []}
          writers={catalogs.writers || []}
          yearMonths={catalogs.yearMonths || []}
          warehouse={query.warehouse}
          writer={query.writer}
          yearMonth={query.yearMonth}
        />
      </div>
      <p className="text-[11px] text-m-text-muted mb-4">{data?.ruleNote}</p>

      <div className="bg-m-card rounded-lg p-4 border border-m-border mb-6">
        <a href={exportHref} className="inline-flex items-center px-3 py-2 bg-m-accent text-m-on-accent rounded text-sm hover:opacity-90">
          Download exception SKUs
        </a>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <KPICard
          title="Fill from stock"
          value={fmtPct(kpis.fillFromStock)}
          subtitle="Available vs recent backorder qty"
        />
        <KPICard
          title="Exception SKUs"
          value={Number(kpis.exceptionSkus || 0).toLocaleString("en-US")}
          subtitle="OH=0, avail≤0, or short vs BO"
        />
        <KPICard title="On hand" value={compactQty(kpis.totalOh || 0)} subtitle="nte_inventory_status OH" />
        <KPICard title="Committed / On PO" value={compactQty(kpis.totalCommitted || 0) + " / " + compactQty(kpis.totalOnPo || 0)} subtitle="comm_av · on_po" />
      </div>

      <ChartContainer title="Warehouse heat — fill, BO, stock">
        <p className="text-[10px] text-m-text-muted mb-2">Fill % and BO qty from invoices. OH / committed / on PO from inventory status.</p>
        <div className="h-80">
          {!(data?.heat || []).length ? (
            <p className="text-sm text-m-text-muted">No warehouse rows.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.heat} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                <XAxis dataKey="warehouse" tick={TICK} />
                <YAxis yAxisId="left" tick={TICK} tickFormatter={(v) => compactQty(Number(v))} />
                <YAxis yAxisId="right" orientation="right" tick={TICK} domain={[0, 100]} tickFormatter={(v) => v + "%"} />
                <Tooltip />
                <Legend />
                <Bar yAxisId="left" dataKey="boQty" name="QTY.BO" fill="#c2185b" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="oh" name="OH" fill="#60a5fa" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="committed" name="Committed" fill="#a78bfa" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="right" dataKey="fill" name="Fill %" fill="#22c55e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </ChartContainer>

      <div className="mt-6">
        <ChartContainer title={"Exception SKUs (" + (data?.exceptions || []).length + " of " + (data?.totalExceptions || 0) + ")"}>
          <DataTable
            pageSize={15}
            columns={[
              { key: "prod", label: "PROD#" },
              { key: "warehouse", label: "WHSE" },
              { key: "rank", label: "Rank" },
              { key: "oh", label: "OH", format: (v) => compactQty(Number(v || 0)) },
              { key: "avail", label: "Avail", format: (v) => compactQty(Number(v || 0)) },
              { key: "onPo", label: "On PO", format: (v) => compactQty(Number(v || 0)) },
              { key: "bo", label: "QTY.BO", format: (v) => compactQty(Number(v || 0)) },
              { key: "shortQty", label: "Short", format: (v) => compactQty(Number(v || 0)) },
              { key: "reason", label: "Reason" },
            ]}
            data={data?.exceptions || []}
          />
        </ChartContainer>
      </div>

      <div className="mt-6">
        <ChartContainer title="Aging exceptions — open BO still short vs stock">
          <p className="text-[10px] text-m-text-muted mb-2">Live SO lines with QTY.BO, age ≥ 14 days, and inventory still OH=0 or avail≤0.</p>
          {!(data?.aging || []).length ? (
            <p className="text-sm text-m-text-muted">No aged short backorders.</p>
          ) : (
            <DataTable
              pageSize={10}
              columns={[
                { key: "orderNum", label: "ORD#" },
                { key: "prod", label: "PROD#" },
                { key: "warehouse", label: "WHSE" },
                { key: "orderAge", label: "Age", format: (v) => Number(v || 0).toFixed(0) },
                { key: "bo", label: "QTY.BO", format: (v) => compactQty(Number(v || 0)) },
                { key: "oh", label: "OH", format: (v) => compactQty(Number(v || 0)) },
                { key: "avail", label: "Avail", format: (v) => compactQty(Number(v || 0)) },
                { key: "onPo", label: "On PO", format: (v) => compactQty(Number(v || 0)) },
              ]}
              data={data.aging}
            />
          )}
        </ChartContainer>
      </div>
    </div>
  );
}
