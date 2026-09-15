"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ChartContainer from "../../components/ChartContainer";
import { useDrillMenu } from "../../components/ContextMenu";
import MarginFilters from "../../components/MarginFilters";
import { compactCount, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { useMarginQuery } from "../../lib/useMarginQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const CHART_LIMIT = 15;
const MIN_SALES = 1000;

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

function pctLabel(pct: any) {
  if (pct == null || !Number.isFinite(Number(pct))) return "—";
  return Number(pct).toFixed(1) + "%";
}

function ranked(rows: any[], key: string, dir: "desc" | "asc", limit: number, minSales?: number) {
  const copy = rows.slice();
  copy.sort(function (a, b) {
    const va = Number(a[key] == null ? 0 : a[key]);
    const vb = Number(b[key] == null ? 0 : b[key]);
    return dir === "asc" ? va - vb : vb - va;
  });
  const out: any[] = [];
  for (let i = 0; i < copy.length && out.length < limit; i++) {
    if (minSales != null && !(Number(copy[i].sales || 0) >= minSales)) continue;
    if (key === "gpPct" && copy[i].gpPct == null) continue;
    out.push(copy[i]);
  }
  return out;
}

export default function MarginProductsPage() {
  const query = useMarginQuery();
  const { go } = useDrillMenu();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const openProduct = useCallback(
    (product: string) => {
      if (!product) return;
      go({ metric: "lines", product: product });
    },
    [go]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/margin/products" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">Margin by Product</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const rows = data?.rows || [];
  const topGp = ranked(rows, "gp", "desc", CHART_LIMIT);
  const bottomGp = ranked(rows, "gp", "asc", CHART_LIMIT);
  const topPct = ranked(rows, "gpPct", "desc", CHART_LIMIT, MIN_SALES);
  const bottomPct = ranked(rows, "gpPct", "asc", CHART_LIMIT, MIN_SALES);

  function gpChart(chartRows: any[], dataKey: string, name: string, fill: string, format: "money" | "pct") {
    if (!chartRows.length) {
      return <p className="text-sm text-m-text-muted">No product margin for this filter.</p>;
    }
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartRows}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
          onClick={(e: any) => {
            const product =
              e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                ? e.activePayload[0].payload.product
                : "";
            if (product) openProduct(String(product));
          }}
        >
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis
            type="number"
            tick={TICK}
            tickFormatter={(v: any) => (format === "pct" ? Number(v).toFixed(1) + "%" : compactMoney(Number(v)))}
          />
          <YAxis type="category" dataKey="product" tick={TICK} width={140} interval={0} />
          <Tooltip formatter={(v: any) => (format === "pct" ? pctLabel(Number(v)) : compactMoney(Number(v || 0)))} />
          <Bar dataKey={dataKey} name={name} fill={fill} radius={[0, 4, 4, 0]} cursor="pointer" />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  const rowItems = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    rowItems.push(
      <tr
        key={row.product}
        className="border-b border-m-border/50 hover:bg-m-card/50 cursor-pointer"
        title="Click for invoice lines"
        onClick={() => openProduct(row.product)}
      >
        <td className="px-4 py-3 text-white">{row.product}</td>
        <td className="px-4 py-3">{row.prodDesc || "—"}</td>
        <td className="px-4 py-3">{row.productLine || "—"}</td>
        <td className="px-4 py-3">{kpiCount(row.hits)}</td>
        <td className="px-4 py-3">{row.units == null ? "—" : compactQty(Number(row.units))}</td>
        <td className="px-4 py-3">{kpiMoney(row.sales)}</td>
        <td className="px-4 py-3">{kpiMoney(row.gp)}</td>
        <td className="px-4 py-3">{pctLabel(row.gpPct)}</td>
        <td className="px-4 py-3">{kpiMoney(row.cost)}</td>
        <td className="px-4 py-3">{row.asp == null ? "—" : kpiMoney(row.asp)}</td>
      </tr>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Margin by Product</h1>
        <MarginFilters
          customers={catalogs.customers || []}
          products={catalogs.products || []}
          customer={query.customer}
          product={query.product}
        />
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        Line-level LINE.EXT and LINE.NET.GP$. GP% charts require ${MIN_SALES.toLocaleString("en-US")}+ sales. Avg selling
        price is sales / shipped qty — there is no list-price column. Click a bar or row for invoice lines.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title={"Top " + topGp.length + " by GP $"}>
          <div style={{ height: Math.max(240, topGp.length * 28 + 32) }}>{gpChart(topGp, "gp", "GP $", "#c2185b", "money")}</div>
        </ChartContainer>
        <ChartContainer title={"Bottom " + bottomGp.length + " by GP $"}>
          <div style={{ height: Math.max(240, bottomGp.length * 28 + 32) }}>
            {gpChart(bottomGp, "gp", "GP $", "#7dd3fc", "money")}
          </div>
        </ChartContainer>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title={"Highest GP % ($" + MIN_SALES.toLocaleString("en-US") + "+ sales)"}>
          <div style={{ height: Math.max(240, topPct.length * 28 + 32) }}>{gpChart(topPct, "gpPct", "GP %", "#c2185b", "pct")}</div>
        </ChartContainer>
        <ChartContainer title={"Lowest GP % ($" + MIN_SALES.toLocaleString("en-US") + "+ sales)"}>
          <div style={{ height: Math.max(240, bottomPct.length * 28 + 32) }}>
            {gpChart(bottomPct, "gpPct", "GP %", "#7dd3fc", "pct")}
          </div>
        </ChartContainer>
      </div>

      <ChartContainer title="Product margin rollup">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border">
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Product</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Description</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Line</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Hits</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Qty</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Sales $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">GP $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">GP %</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">COGS $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">ASP</th>
              </tr>
            </thead>
            <tbody>{rowItems}</tbody>
          </table>
          {!rows.length ? <p className="text-sm text-m-text-muted px-4 py-6">No product margin for this filter.</p> : null}
        </div>
      </ChartContainer>
    </div>
  );
}
