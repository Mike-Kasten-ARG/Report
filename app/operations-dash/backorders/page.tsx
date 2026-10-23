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
import { formatMonth } from "../../lib/format/display";
import { warehouseChartLabel } from "../../lib/opsDisplay";
import { useOpsQuery } from "../../lib/useOpsQuery";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { UiError } from "../../components/UiStates";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

function fmtDate(value: unknown) {
  const t = String(value == null ? "" : value).trim();
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(t)) {
    return Number(t.slice(5, 7)) + "/" + Number(t.slice(8, 10)) + "/" + t.slice(0, 4);
  }
  return t || "—";
}

function fmtUsd(n: number) {
  return Number(n || 0).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

function matchesSearch(row: any, needle: string) {
  if (!needle) return true;
  const hay = [row.orderNum, row.customer, row.prod, row.warehouse, row.writer, row.branch].join(" ").toLowerCase();
  return hay.indexOf(needle) >= 0;
}

export default function OpsBackordersPage() {
  const query = useOpsQuery();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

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
    return <DashPageSkeleton title="Order Flow & Back Orders" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Order Flow & Back Orders</h1>
        <UiError error={error} />
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const totals = data?.totals || {};
  const warehouseRows = (data?.byWarehouse || []).map((row: any) => ({
    warehouse: warehouseChartLabel(row.warehouse, row),
    qtyBo: row.qtyBo,
  }));
  const monthRows = (data?.boByMonth || []).map((row: any) => ({
    yearmonth: formatMonth(row.yearmonth),
    bo: row.bo,
  }));
  const prodRows = (data?.byProd || []).map((row: any) => ({
    prod: clip(row.label, 18),
    qtyBo: row.value,
  }));
  const needle = search.trim().toLowerCase();
  const openRows = (data?.openOrders || []).filter((row: any) => matchesSearch(row, needle));
  const shownQty = openRows.reduce((sum: number, row: any) => sum + Number(row.qtyBo || 0), 0);
  const shownAmt = openRows.reduce((sum: number, row: any) => sum + Number(row.openAmt || 0), 0);
  const matching = Number(totals.matchingLines || totals.lines || 0);
  const loaded = Number(
    totals.previewLines != null ? totals.previewLines : (data?.openOrders || []).length
  );
  const truncated = matching > loaded;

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
        <ChartContainer title="Backordered quantity by warehouse">
          <div className="h-64">
            {!warehouseRows.length ? (
              <p className="text-sm text-m-text-muted">No backordered quantity for this filter.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={warehouseRows} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="warehouse" tick={TICK} />
                  <YAxis tick={TICK} tickFormatter={(v) => compactQty(Number(v))} />
                  <Tooltip />
                  <Bar dataKey="qtyBo" name="Backordered quantity" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
        <ChartContainer title="Backordered quantity by product">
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
                  <Bar dataKey="qtyBo" name="Backordered quantity" fill="#7dd3fc" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>

      <div className="mb-6">
        <ChartContainer title="Backorder rate by month">
          <div className="h-72">
            {!monthRows.length ? (
              <p className="text-sm text-m-text-muted">No monthly backorder rate.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthRows} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                  <XAxis dataKey="yearmonth" tick={TICK} />
                  <YAxis tick={TICK} domain={[0, 100]} tickFormatter={(v) => v + "%"} />
                  <Tooltip formatter={(v: any) => Number(v || 0).toFixed(1) + "%"} />
                  <Line type="monotone" dataKey="bo" name="Backorder rate" stroke="#93c5fd" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </ChartContainer>
      </div>

      <ChartContainer title="Open backorders">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
          <p className="text-xs text-m-text-muted max-w-3xl">
            Live sales-order lines still short, oldest first.
            {truncated
              ? " Showing " +
                loaded.toLocaleString("en-US") +
                " of " +
                matching.toLocaleString("en-US") +
                " lines (oldest first). All " +
                matching.toLocaleString("en-US") +
                " lines total " +
                compactMoney(Number(totals.openAmt || 0)) +
                "."
              : " " +
                Number(totals.orders || 0).toLocaleString("en-US") +
                " orders · " +
                compactQty(Number(totals.qtyBo || 0)) +
                " units · " +
                compactMoney(Number(totals.openAmt || 0)) +
                "."}
            {" Avg age "}
            {Number(totals.orderAge || 0).toFixed(0)} days across every matching line.
            {needle
              ? " Filtered to " +
                openRows.length.toLocaleString("en-US") +
                " lines · " +
                compactQty(shownQty) +
                " units · " +
                compactMoney(shownAmt) +
                "."
              : ""}
            {" Click a row for that order’s lines."}
          </p>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
            Search
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order, customer, product, writer…"
              className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text normal-case tracking-normal w-64 focus:outline-none focus:border-m-accent"
            />
          </label>
        </div>
        {!openRows.length ? (
          <p className="text-sm text-m-text-muted">
            {needle ? "No open backorders match that search." : "No live backorder lines for this filter."}
          </p>
        ) : (
          <DataTable
            key={needle}
            pageSize={15}
            columns={[
              { key: "orderNum", label: "Order #" },
              { key: "customer", label: "Customer" },
              { key: "prod", label: "Product" },
              { key: "warehouse", label: "Warehouse", format: (v) => warehouseChartLabel(v) },
              { key: "writer", label: "Writer" },
              { key: "date", label: "Order date", format: (v) => fmtDate(v) },
              { key: "orderAge", label: "Days open", format: (v) => Number(v || 0).toFixed(0) },
              { key: "qtyBo", label: "Backordered quantity", format: (v) => compactQty(Number(v || 0)) },
              { key: "openAmt", label: "Open $", format: (v) => fmtUsd(Number(v || 0)) },
            ]}
            data={openRows}
            drilldown={(row) =>
              row.orderNum && row.orderNum !== "Unknown"
                ? { dash: "orders", metric: "lines", order: row.orderNum, status: "Back Order" }
                : null
            }
          />
        )}
      </ChartContainer>
    </div>
  );
}
