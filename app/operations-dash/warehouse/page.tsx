"use client";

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
import ExportButtons from "../../components/ExportButtons";
import OpsFilters from "../../components/OpsFilters";
import { compactQty } from "../../components/OpenOrderControls";
import { fmtPct } from "../../lib/glFormat";
import { useOpsQuery } from "../../lib/useOpsQuery";
import { tenantListColumns } from "../../lib/tenantListColumn";
import { useWarehouseLoad } from "../../lib/useWarehouseLoad";
import { DashPageSkeleton } from "../../components/DashLoadStates";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function PulseCard() {
  return <div className="h-[7.5rem] rounded-xl border border-m-border bg-m-card animate-pulse" />;
}

export default function OpsWarehousePage() {
  const query = useOpsQuery();
  const { data, loading, filling, error } = useWarehouseLoad(query.suffix);

  if (error && !data) {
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

  if (loading && !data) {
    return <DashPageSkeleton title="Warehouse Readiness" kpis={4} charts={1} tables={1} />;
  }

  const catalogs = data?.catalogs || {};
  const kpis = data?.kpis || {};
  const showFill = kpis.fillFromStock != null || !filling;
  const showExceptions = kpis.exceptionSkus != null || !filling;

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
      {filling ? (
        <p className="text-[11px] text-m-accent mb-4">Loading exception SKUs and aging backorders…</p>
      ) : null}

      <div className="bg-m-card rounded-lg p-4 border border-m-border mb-6">
        <ExportButtons
          path="/api/ops/warehouse"
          suffix={query.suffix}
          csvLabel="Export CSV"
          xlsxLabel="Export Excel"
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {showFill ? (
          <KPICard
            title="Fill from stock"
            value={fmtPct(kpis.fillFromStock)}
            subtitle="Available vs recent backorder qty"
          />
        ) : (
          <PulseCard />
        )}
        {showExceptions ? (
          <KPICard
            title="Exception SKUs"
            value={Number(kpis.exceptionSkus || 0).toLocaleString("en-US")}
            subtitle="OH=0, avail≤0, or short vs BO"
          />
        ) : (
          <PulseCard />
        )}
        <KPICard title="On hand" value={compactQty(kpis.totalOh || 0)} subtitle="Current warehouse on hand" />
        <KPICard title="Committed / On PO" value={compactQty(kpis.totalCommitted || 0) + " / " + compactQty(kpis.totalOnPo || 0)} subtitle="Committed vs on PO" />
      </div>

      <ChartContainer title="Warehouse heat — fill, BO, stock" loading={!!loading && !(data?.heat || []).length}>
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
                <Bar yAxisId="left" dataKey="boQty" name="Qty Backordered" fill="#c2185b" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="oh" name="OH" fill="#60a5fa" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="committed" name="Committed" fill="#a78bfa" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="right" dataKey="fill" name="Fill %" fill="#22c55e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </ChartContainer>

      <div className="mt-6">
        <ChartContainer
          title={"Exception SKUs (" + (data?.exceptions || []).length + " of " + (data?.totalExceptions || 0) + ")"}
          loading={!!filling && !(data?.exceptions || []).length}
        >
          <DataTable
            pageSize={15}
            columns={[
              ...tenantListColumns(data?.exceptions || []),
              { key: "prod", label: "Product" },
              { key: "warehouse", label: "Warehouse" },
              { key: "rank", label: "Overall Rank" },
              { key: "oh", label: "OH", format: (v) => compactQty(Number(v || 0)) },
              { key: "avail", label: "Avail", format: (v) => compactQty(Number(v || 0)) },
              { key: "onPo", label: "On PO", format: (v) => compactQty(Number(v || 0)) },
              { key: "bo", label: "Qty Backordered", format: (v) => compactQty(Number(v || 0)) },
              { key: "shortQty", label: "Short", format: (v) => compactQty(Number(v || 0)) },
              { key: "reason", label: "Reason" },
            ]}
            data={data?.exceptions || []}
          />
        </ChartContainer>
      </div>

      <div className="mt-6">
        <ChartContainer
          title="Aging exceptions — open BO still short vs stock"
          loading={!!filling && !(data?.aging || []).length}
        >
          <p className="text-[10px] text-m-text-muted mb-2">Open sales-order lines with backordered quantity, age ≥ 14 days, and inventory still on hand 0 or available ≤ 0.</p>
          {!(data?.aging || []).length ? (
            <p className="text-sm text-m-text-muted">No aged short backorders.</p>
          ) : (
            <DataTable
              pageSize={10}
              columns={[
                ...tenantListColumns(data.aging),
                { key: "orderNum", label: "Order" },
                { key: "prod", label: "Product" },
                { key: "warehouse", label: "Warehouse" },
                { key: "orderAge", label: "Age", format: (v) => Number(v || 0).toFixed(0) },
                { key: "bo", label: "Qty Backordered", format: (v) => compactQty(Number(v || 0)) },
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
