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
import ReturnsFilters from "../../components/ReturnsFilters";
import { compactCount, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { useReturnsQuery } from "../../lib/useReturnsQuery";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { rowEntityKey, showTenantColumn } from "../../lib/tenantListColumn";

const TICK = { fill: "#9e8fb8", fontSize: 11 };
const CHART_LIMIT = 15;

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

function pctLabel(rate: any) {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return (rate * 100).toFixed(1) + "%";
}

function topRows(rows: any[], key: string, limit: number) {
  const copy = rows.slice();
  copy.sort(function (a, b) {
    return Number(b[key] || 0) - Number(a[key] || 0);
  });
  const out = [];
  for (let i = 0; i < copy.length && out.length < limit; i++) out.push(copy[i]);
  return out;
}

export default function ReturnsProductsPage() {
  const query = useReturnsQuery();
  const { go } = useDrillMenu();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const openProduct = useCallback(
    (product: string) => {
      if (!product) return;
      go({ dash: "returns", metric: "returnSales", product: product });
    },
    [go]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/returns/products" + query.suffix)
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
    return <DashPageSkeleton title="Return Products" kpis={4} charts={1} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Return Products</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const rows = data?.rows || [];
  const byDollars = topRows(rows, "returnSales", CHART_LIMIT);
  const rateSource = [];
  for (let i = 0; i < rows.length; i++) {
    if (Number(rows[i].sales || 0) > 0) rateSource.push(rows[i]);
  }
  const byRate = topRows(rateSource, "pctOfSales", CHART_LIMIT);
  const dollarHeight = Math.max(240, byDollars.length * 28 + 32);
  const rateHeight = Math.max(240, byRate.length * 28 + 32);

  const rowItems = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    rowItems.push(
      <tr
        key={rowEntityKey(row, row.product)}
        className="border-b border-m-border/50 hover:bg-m-card/50 cursor-pointer"
        title="Click for raw data · export Excel from the drilldown"
        onClick={() => openProduct(row.product)}
      >
        {showTenantColumn(rows) ? <td className="px-4 py-3">{row.tenant}</td> : null}
        <td className="px-4 py-3 text-white">{row.product}</td>
        <td className="px-4 py-3">{row.prodDesc || "—"}</td>
        <td className="px-4 py-3">{row.productLine || "—"}</td>
        <td className="px-4 py-3">{kpiCount(row.lineCount)}</td>
        <td className="px-4 py-3">{row.returnQty == null ? "—" : compactQty(Number(row.returnQty))}</td>
        <td className="px-4 py-3">{kpiMoney(row.returnSales)}</td>
        <td className="px-4 py-3">{kpiMoney(row.sales)}</td>
        <td className="px-4 py-3">{pctLabel(row.pctOfSales)}</td>
      </tr>
    );
  }
  const emptyRows = !rows.length ? <p className="text-sm text-m-text-muted px-4 py-6">No product returns for this filter.</p> : null;

  const dollarBody = !byDollars.length ? (
    <p className="text-sm text-m-text-muted">No return dollars by product.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={byDollars}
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
        <XAxis type="number" tick={TICK} tickFormatter={(v: any) => compactMoney(Number(v))} />
        <YAxis type="category" dataKey="product" tick={TICK} width={140} interval={0} />
        <Tooltip formatter={(v: any) => compactMoney(Number(v || 0))} />
        <Bar dataKey="returnSales" name="Return $" fill="#7dd3fc" radius={[0, 4, 4, 0]} cursor="pointer" />
      </BarChart>
    </ResponsiveContainer>
  );

  const rateBody = !byRate.length ? (
    <p className="text-sm text-m-text-muted">No return-rate mix for this filter.</p>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={byRate}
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
        <XAxis type="number" tick={TICK} tickFormatter={(v: any) => (Number(v) * 100).toFixed(1) + "%"} />
        <YAxis type="category" dataKey="product" tick={TICK} width={140} interval={0} />
        <Tooltip formatter={(v: any) => pctLabel(Number(v))} />
        <Bar dataKey="pctOfSales" name="Return rate" fill="#c2185b" radius={[0, 4, 4, 0]} cursor="pointer" />
      </BarChart>
    </ResponsiveContainer>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Return Products</h1>
        <ReturnsFilters
          customers={catalogs.customers || []}
          products={catalogs.products || []}
          customer={query.customer}
          product={query.product}
        />
      </div>
      <p className="text-sm text-m-text-muted mb-6">
        Charts are the primary view. Click a bar or row for raw return lines, then Download Excel.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <ChartContainer title={"Top " + byDollars.length + " products by return $"}>
          <div style={{ height: dollarHeight }}>{dollarBody}</div>
        </ChartContainer>
        <ChartContainer title={"Highest return rate (vs own sales)"}>
          <div style={{ height: rateHeight }}>{rateBody}</div>
        </ChartContainer>
      </div>

      <ChartContainer title="Product return rollup">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border">
                {showTenantColumn(rows) ? <th className="px-4 py-3 text-left text-m-text-muted font-medium">Tenant</th> : null}
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Product</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Description</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Line</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Lines</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Return qty</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Return $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Sales $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Return rate</th>
              </tr>
            </thead>
            <tbody>{rowItems}</tbody>
          </table>
          {emptyRows}
        </div>
      </ChartContainer>
    </div>
  );
}
