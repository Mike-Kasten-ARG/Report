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
import OpsFilters from "../../components/OpsFilters";
import { compactMoney, compactQty, clip } from "../../components/OpenOrderControls";
import { useOpsQuery } from "../../lib/useOpsQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

export default function OpsBackordersPage() {
  const query = useOpsQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/ops/backorders" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Order Flow & Back Orders</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const totals = data?.totals || {};
  const prodRows = (data?.byProd || []).map((row: any) => ({
    prod: clip(row.label, 18),
    qtyBo: row.value,
  }));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Order Flow & Back Orders</h1>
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
        <ChartContainer title="Total Backorder Qty by WHSE">
          <div className="h-64">
            {!(data?.byWarehouse || []).length ? (
              <p className="text-sm text-m-text-muted">No backorder qty for this filter.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.byWarehouse} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="warehouse" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactQty(Number(v))} />
                  <Tooltip />
                  <Bar dataKey="qtyBo" name="QTY.BO" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
        <ChartContainer title="Sum of QTY.BO by PROD">
          <div className="h-64">
            {!prodRows.length ? (
              <p className="text-sm text-m-text-muted">No backordered products.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={prodRows} margin={{ top: 8, right: 8, left: 0, bottom: 32 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="prod" tick={TICK} interval={0} angle={-25} textAnchor="end" height={48} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactQty(Number(v))} />
                  <Tooltip />
                  <Bar dataKey="qtyBo" name="QTY.BO" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ChartContainer title="Open orders (live SO)">
          <p className="text-[10px] text-m-text-muted mb-2">
            Top {Number(totals.orders || 0).toLocaleString("en-US")} by OPEN.AMT · avg age{" "}
            {Number(totals.orderAge || 0).toFixed(1)} days · {compactMoney(totals.openAmt || 0)}
          </p>
          <DataTable
            pageSize={12}
            columns={[
              { key: "orderNum", label: "ORD#" },
              { key: "branch", label: "BRANCH" },
              { key: "writer", label: "WRITER" },
              { key: "date", label: "DATE" },
              { key: "orderAge", label: "Order Age", format: (v) => Number(v || 0).toFixed(0) },
              { key: "openAmt", label: "OPEN.AMT", format: (v) => compactMoney(Number(v || 0)) },
            ]}
            data={data?.openOrders || []}
          />
        </ChartContainer>
        <ChartContainer title="Back Order Rate % by YearMonth">
          <div className="h-72">
            {!(data?.boByMonth || []).length ? (
              <p className="text-sm text-m-text-muted">No monthly backorder rate.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.boByMonth} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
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
