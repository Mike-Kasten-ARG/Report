"use client";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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
import DataTable from "../../components/DataTable";
import { useDrillMenu } from "../../components/ContextMenu";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

const RANK_OPTIONS = [
  { id: "sales", label: "Sales" },
  { id: "units", label: "Units Sold" },
  { id: "hits", label: "Hits" },
  { id: "gp", label: "GP$" },
  { id: "gpPct", label: "GP%" },
];

function compactMoney(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(1) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function money(n: number) {
  return "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function clip(text: string, n: number) {
  const value = String(text || "");
  if (value.length <= n) return value;
  return value.slice(0, n - 1) + "…";
}

function formatMetric(by: string, value: number) {
  if (by === "gpPct") return Number(value || 0).toFixed(1) + "%";
  if (by === "units" || by === "hits") return Number(value || 0).toLocaleString("en-US");
  return compactMoney(Number(value || 0));
}

function ProductTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-[#1a1024] border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.product}</p>
      {row.description ? <p className="text-m-text-muted mb-1">{row.description}</p> : null}
      <p className="text-[#c2185b]">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className="text-m-text-muted">Units: {Number(row.units || 0).toLocaleString("en-US")}</p>
      <p className="text-m-text-muted">Hits: {Number(row.hits || 0).toLocaleString("en-US")} invoices</p>
      <p className="text-green-400">GP$: {compactMoney(Number(row.gp) || 0)}</p>
      <p className="text-m-text-muted">GP%: {Number(row.gpPct || 0).toFixed(1)}%</p>
    </div>
  );
}

export default function TopProducts() {
  const { year, month, suffix } = useInvoiceQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { go } = useDrillMenu();
  const by = RANK_OPTIONS.some((opt) => opt.id === (searchParams.get("by") || "sales"))
    ? searchParams.get("by") || "sales"
    : "sales";
  const productLine = searchParams.get("productLine") || "all";
  const priceGroup = searchParams.get("priceGroup") || "all";
  const vendor = searchParams.get("vendor") || "all";

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === "all" || (key === "by" && value === "sales")) params.delete(key);
      else params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    const params = new URLSearchParams(suffix.charAt(0) === "?" ? suffix.slice(1) : suffix);
    if (by && by !== "sales") params.set("by", by);
    if (productLine !== "all") params.set("productLine", productLine);
    if (priceGroup !== "all") params.set("priceGroup", priceGroup);
    if (vendor !== "all") params.set("vendor", vendor);
    const qs = params.toString();
    setLoading(true);
    setError(null);
    fetch("/api/top-products" + (qs ? "?" + qs : ""))
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) {
          setError(d.error);
        } else {
          setData(d);
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [year, month, suffix, by, productLine, priceGroup, vendor]);

  const products = data?.products || [];
  const productLines = data?.productLines || [];
  const priceGroups = data?.priceGroups || [];
  const vendors = data?.vendors || [];
  const rankLabel = (RANK_OPTIONS.filter((opt) => opt.id === by)[0] || RANK_OPTIONS[0]).label;
  const chartRows = products.slice(0, 12).map((row: any) => ({
    ...row,
    label: clip(row.product, 14),
    rankValue: Number(row[by === "gpPct" ? "gpPct" : by] || 0),
  }));

  const selectClass =
    "bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-[#c2185b]";

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">Top Products</h1>
      <p className="text-sm text-m-text-muted mb-6">Rank SKUs by the metric that matters, then slice by line, price group, or vendor.</p>

      <div className="flex flex-wrap items-end gap-3 mb-4">
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Product line
          <select value={productLine} onChange={(e) => setParam("productLine", e.target.value)} className={selectClass} title="Product line">
            <option value="all">All lines</option>
            {productLine !== "all" && productLines.indexOf(productLine) === -1 ? <option value={productLine}>{productLine}</option> : null}
            {productLines.map((name: string) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Price group
          <select value={priceGroup} onChange={(e) => setParam("priceGroup", e.target.value)} className={selectClass} title="Price group">
            <option value="all">All price groups</option>
            {priceGroup !== "all" && priceGroups.indexOf(priceGroup) === -1 ? <option value={priceGroup}>{priceGroup}</option> : null}
            {priceGroups.map((name: string) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          Vendor
          <select value={vendor} onChange={(e) => setParam("vendor", e.target.value)} className={selectClass} title="Vendor">
            <option value="all">All vendors</option>
            {vendor !== "all" && vendors.indexOf(vendor) === -1 ? <option value={vendor}>{vendor}</option> : null}
            {vendors.map((name: string) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2 mb-8">
        {RANK_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setParam("by", opt.id)}
            className={
              "px-3 py-1.5 rounded text-sm border transition-colors " +
              (by === opt.id
                ? "bg-[#c2185b] text-white border-[#c2185b]"
                : "bg-m-card text-m-text border-m-border hover:text-white hover:border-m-accent/50")
            }
          >
            {opt.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      ) : loading && !data ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
        </div>
      ) : (
        <>
          <ChartContainer title={"Top 12 by " + rankLabel}>
            <p className="text-[10px] text-m-text-muted mb-2">
              Hits = unique invoices. GP% ranks products with at least $1,000 in sales. Click a bar for invoice lines.
            </p>
            {chartRows.length === 0 ? (
              <p className="text-sm text-m-text-muted px-1">No products for this filter.</p>
            ) : (
              <div style={{ height: Math.max(280, chartRows.length * 36) }} className={loading ? "opacity-60" : ""}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartRows}
                    layout="vertical"
                    margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
                    onClick={(e: any) => {
                      const product =
                        e && e.activePayload && e.activePayload[0] && e.activePayload[0].payload
                          ? e.activePayload[0].payload.product
                          : "";
                      if (product) go({ metric: "lines", product });
                    }}
                  >
                    <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
                    <XAxis type="number" tick={TICK} tickFormatter={(v) => formatMetric(by, Number(v))} />
                    <YAxis type="category" dataKey="label" tick={TICK} width={118} interval={0} />
                    <Tooltip content={<ProductTooltip />} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
                    <Bar dataKey="rankValue" name={rankLabel} fill="#c2185b" radius={[0, 4, 4, 0]} cursor="pointer" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartContainer>

          <div className="bg-m-card rounded-lg p-5 border border-m-border mt-8">
            <h3 className="text-sm font-medium text-m-text-muted mb-4">Top products by {rankLabel}</h3>
            <DataTable
              columns={[
                { key: "product", label: "Product" },
                { key: "description", label: "Description" },
                { key: "productLine", label: "Line" },
                { key: "priceGroup", label: "Price group" },
                { key: "vendor", label: "Vendor" },
                { key: "units", label: "Units", format: (v: number) => Number(v || 0).toLocaleString("en-US") },
                { key: "hits", label: "Hits", format: (v: number) => Number(v || 0).toLocaleString("en-US") },
                { key: "sales", label: "Sales", format: (v: number) => money(v) },
                { key: "gp", label: "GP$", format: (v: number) => money(v) },
                { key: "gpPct", label: "GP%", format: (v: number) => Number(v || 0).toFixed(1) + "%" },
              ]}
              data={products}
              drilldown={(row) => ({ metric: "lines", product: row.product })}
            />
          </div>
        </>
      )}
    </div>
  );
}
