"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ChartContainer from "../../components/ChartContainer";
import ReturnsFilters from "../../components/ReturnsFilters";
import { compactCount, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { useReturnsQuery } from "../../lib/useReturnsQuery";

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

export default function ReturnsProductsPage() {
  const query = useReturnsQuery();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const openProduct = useCallback(
    (product: string) => {
      const params = new URLSearchParams();
      if (query.year) params.set("year", query.year);
      if (query.month) params.set("month", query.month);
      if (query.salesman) params.set("salesman", query.salesman);
      if (query.branch) params.set("branch", query.branch);
      if (query.customer) params.set("customer", query.customer);
      if (product) params.set("product", product);
      router.push("/returns-dash/lines" + (params.toString() ? "?" + params.toString() : ""));
    },
    [query.branch, query.customer, query.month, query.salesman, query.year, router]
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
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );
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
  const rowItems = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    rowItems.push(
      <tr
        key={row.product}
        className="border-b border-m-border/50 hover:bg-m-card/50 cursor-pointer"
        title="Open this product's return lines"
        onClick={() => openProduct(row.product)}
      >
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
      <p className="text-sm text-m-text-muted mb-6">Grouped by PROD with PROD.LINE. Return rate is vs that SKU's positive QTY.SHP sales. Click a row for lines.</p>
      <ChartContainer title="Product return rollup">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border">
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
