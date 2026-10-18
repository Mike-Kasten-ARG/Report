"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ChartContainer from "../../components/ChartContainer";
import ReturnsFilters from "../../components/ReturnsFilters";
import { compactCount, compactMoney, compactQty } from "../../components/OpenOrderControls";
import { useReturnsQuery } from "../../lib/useReturnsQuery";
import { DashPageSkeleton } from "../../components/DashLoadStates";
import { rowEntityKey, showTenantColumn } from "../../lib/tenantListColumn";

function kpiMoney(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactMoney(Number(value));
}

function kpiCount(value: any) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return compactCount(Number(value));
}

export default function ReturnsLinesPage() {
  const query = useReturnsQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(query.q || "");

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all") params.delete(key);
      else params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  const keepFilters = useCallback(
    (extra: Record<string, string>) => {
      const params = new URLSearchParams();
      if (query.year) params.set("year", query.year);
      if (query.month) params.set("month", query.month);
      if (query.salesman) params.set("salesman", query.salesman);
      if (query.branch) params.set("branch", query.branch);
      const keys = Object.keys(extra);
      for (let i = 0; i < keys.length; i++) {
        if (extra[keys[i]]) params.set(keys[i], extra[keys[i]]);
      }
      return params.toString() ? "?" + params.toString() : "";
    },
    [query.branch, query.month, query.salesman, query.year]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/returns/lines" + query.suffix)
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
    return <DashPageSkeleton title="Return Lines" kpis={4} charts={0} tables={1} />;
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-white mb-6">Return Lines</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const catalogs = data?.catalogs || {};
  const totals = data?.totals || {};
  const rows = data?.rows || [];
  const extraCount =
    Number(totals.matching || 0) > Number(totals.loaded || 0)
      ? " of " + Number(totals.matching || 0).toLocaleString("en-US")
      : "";
  const rowItems = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    rowItems.push(
      <tr key={rowEntityKey(row, row.invoice + "-" + row.product, String(i))} className="border-b border-m-border/50 hover:bg-m-card/50">
        {showTenantColumn(rows) ? <td className="px-4 py-3">{row.tenant}</td> : null}
        <td className="px-4 py-3">{row.date || "—"}</td>
        <td className="px-4 py-3">
          <button className="text-white hover:text-m-accent" onClick={() => router.push("/invoice-dash/drilldown" + keepFilters({ metric: "lines", invoice: row.invoice }))}>
            {row.invoice || "—"}
          </button>
        </td>
        <td className="px-4 py-3">
          <button className="hover:text-m-accent" onClick={() => setParam("customer", row.customer)}>
            {row.customer}
          </button>
        </td>
        <td className="px-4 py-3">{row.salesman}</td>
        <td className="px-4 py-3">{row.branch}</td>
        <td className="px-4 py-3">
          <button className="text-white hover:text-m-accent" onClick={() => setParam("product", row.product)}>
            {row.product}
          </button>
        </td>
        <td className="px-4 py-3">{row.qty == null ? "—" : compactQty(Number(row.qty))}</td>
        <td className="px-4 py-3">{row.absQty == null ? "—" : compactQty(Number(row.absQty))}</td>
        <td className="px-4 py-3">{kpiMoney(row.sales)}</td>
        <td className="px-4 py-3">{kpiMoney(row.gp)}</td>
      </tr>
    );
  }
  const emptyRows = !rows.length ? <p className="text-sm text-m-text-muted px-4 py-6">No return lines for this filter.</p> : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">Return Lines</h1>
        <ReturnsFilters
          customers={catalogs.customers || []}
          products={catalogs.products || []}
          customer={query.customer}
          product={query.product}
        />
      </div>
      <p className="text-sm text-m-text-muted mb-4">
        Showing {kpiCount(totals.loaded)}
        {extraCount} return lines. Click an invoice for detail; customer and product filters apply.
      </p>
      <div className="flex flex-wrap items-end gap-3 mb-6">
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Search
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") setParam("q", search.trim());
            }}
            onBlur={() => setParam("q", search.trim())}
            placeholder="Invoice, customer, product"
            className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-m-accent min-w-[220px]"
          />
        </label>
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Sort
          <select
            value={query.sort || "date"}
            onChange={(e) => setParam("sort", e.target.value === "date" ? "" : e.target.value)}
            className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-m-accent"
          >
            <option value="date">Date</option>
            <option value="sales">Return $</option>
            <option value="absQty">Abs qty</option>
            <option value="customer">Customer</option>
            <option value="product">Product</option>
            <option value="gp">GP $</option>
          </select>
        </label>
      </div>

      <ChartContainer title="Return lines">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border">
                {showTenantColumn(rows) ? <th className="px-4 py-3 text-left text-m-text-muted font-medium">Tenant</th> : null}
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Date</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Invoice</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Customer</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Salesman</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Branch</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Product</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Qty</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Abs qty</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">Return $</th>
                <th className="px-4 py-3 text-left text-m-text-muted font-medium">GP $</th>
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
