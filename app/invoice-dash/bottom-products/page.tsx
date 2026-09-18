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
import { useDrillMenu } from "../../components/ContextMenu";
import { FilterMultiSelect } from "../../components/OpenOrderControls";
import { filterOptionKind, overlayFilterOption } from "../../lib/demo/overlay";
import { useDemoMode } from "../../lib/demo/useDemoMode";
import { setCsvParam } from "../../lib/dimensionFilters";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";

const TICK = { fill: "#9e8fb8", fontSize: 11 };

const PRODUCT_RANK = [
  { id: "sales", label: "Sales" },
  { id: "units", label: "Units Sold" },
  { id: "hits", label: "Hits" },
  { id: "gp", label: "GP$" },
  { id: "gpPct", label: "GP%" },
];

const CUSTOMER_RANK = [
  { id: "growth", label: "Lowest variance YoY" },
  { id: "sales", label: "Lowest Sales" },
  { id: "gpPct", label: "Lowest GP%" },
  { id: "gp", label: "Lowest GP$" },
];

const SELECT_CLASS =
  "bg-m-dark border border-m-border rounded px-2 py-1.5 text-sm text-m-text focus:outline-none focus:border-m-accent";

function compactMoney(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(1) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function clip(text: string, n: number) {
  const value = String(text || "");
  if (value.length <= n) return value;
  return value.slice(0, n - 1) + "…";
}

function formatPct(pct: number | null | undefined) {
  if (pct == null || Number.isNaN(Number(pct))) return "N/A";
  const n = Number(pct);
  return (n >= 0 ? "+" : "") + n.toFixed(1) + "%";
}

function formatMetric(by: string, value: number) {
  if (by === "gpPct") return Number(value || 0).toFixed(1) + "%";
  if (by === "units" || by === "hits") return Number(value || 0).toLocaleString("en-US");
  return compactMoney(Number(value || 0));
}

function rankValue(row: any, by: string) {
  if (by === "gpPct") return Number(row.gpPct || 0);
  if (by === "growth") return Number(row.growth || 0);
  if (by === "gp") return Number(row.gp || 0);
  if (by === "units") return Number(row.units || 0);
  if (by === "hits") return Number(row.hits || 0);
  return Number(row.sales || 0);
}

function FilterSelect({
  title,
  value,
  options,
  allLabel,
  onChange,
}: {
  title: string;
  value: string;
  options: string[];
  allLabel: string;
  onChange: (value: string) => void;
}) {
  const { enabled } = useDemoMode();
  const kind = filterOptionKind(title);
  function format(name: string) {
    return enabled && kind ? overlayFilterOption(kind, name) : name;
  }
  return (
    <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
      {title}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={SELECT_CLASS} title={title}>
        <option value="all">{allLabel}</option>
        {value !== "all" && options.indexOf(value) === -1 ? <option value={value}>{format(value)}</option> : null}
        {options.map((name) => (
          <option key={name} value={name}>
            {format(name)}
          </option>
        ))}
      </select>
    </label>
  );
}

function RankToggles({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2 mb-8">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={
            "px-3 py-1.5 rounded text-sm border transition-colors " +
            (value === opt.id
              ? "bg-m-accent text-m-on-accent border-m-accent"
              : "bg-m-card text-m-text border-m-border hover:text-white hover:border-m-accent/50")
          }
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function RankedBars({
  rows,
  by,
  rankLabel,
  yWidth,
  tooltip,
  onSelect,
  loading,
}: {
  rows: any[];
  by: string;
  rankLabel: string;
  yWidth: number;
  tooltip: any;
  onSelect: (row: any) => void;
  loading?: boolean;
}) {
  if (!rows.length) return <p className="text-sm text-m-text-muted px-1">No rows for this filter.</p>;
  return (
    <div style={{ height: Math.max(280, rows.length * 36) }} className={loading ? "opacity-60" : ""}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
          onClick={(e: any) => {
            const row = e && e.activePayload && e.activePayload[0] ? e.activePayload[0].payload : null;
            if (row) onSelect(row);
          }}
        >
          <CartesianGrid stroke="#2d2240" strokeDasharray="3 3" />
          <XAxis type="number" tick={TICK} tickFormatter={(v) => formatMetric(by, Number(v))} />
          <YAxis type="category" dataKey="label" tick={TICK} width={yWidth} interval={0} />
          <Tooltip content={tooltip} cursor={{ fill: "rgba(194,24,91,0.12)" }} />
          <Bar dataKey="rankValue" name={rankLabel} fill="#c2185b" radius={[0, 4, 4, 0]} cursor="pointer" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function ProductTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.product}</p>
      {row.description ? <p className="text-m-text-muted mb-1">{row.description}</p> : null}
      <p className="text-m-accent">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className="text-m-text-muted">Units: {Number(row.units || 0).toLocaleString("en-US")}</p>
      <p className="text-m-text-muted">Hits: {Number(row.hits || 0).toLocaleString("en-US")} invoices</p>
      <p className="text-green-400">GP$: {compactMoney(Number(row.gp) || 0)}</p>
      <p className="text-m-text-muted">GP%: {Number(row.gpPct || 0).toFixed(1)}%</p>
    </div>
  );
}

function CustomerTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload || {};
  const growthClass = Number(row.growth) >= 0 ? "text-green-400" : "text-red-400";
  return (
    <div className="bg-m-dark border border-m-border rounded px-3 py-2 text-xs">
      <p className="text-white mb-1">{row.name}</p>
      <p className="text-m-text-muted mb-1">
        {row.category} · {row.state} · {Number(row.invoices || 0).toLocaleString("en-US")} invoices
      </p>
      <p className="text-m-accent">Sales: {compactMoney(Number(row.sales) || 0)}</p>
      <p className={growthClass}>
        YoY: {compactMoney(Number(row.growth) || 0)}
        {row.previous > 0 ? " · " + formatPct(row.growthPct) : " · new"}
      </p>
      <p className="text-green-400">GP$: {compactMoney(Number(row.gp) || 0)}</p>
      <p className="text-m-text-muted">GP%: {Number(row.gpPct || 0).toFixed(1)}%</p>
    </div>
  );
}

export default function BottomProducts() {
  const { year, month, suffix, productLines, priceGroups } = useInvoiceQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { go } = useDrillMenu();

  const by = PRODUCT_RANK.some((opt) => opt.id === (searchParams.get("by") || "sales"))
    ? searchParams.get("by") || "sales"
    : "sales";
  const vendor = searchParams.get("vendor") || "all";
  const custBy = CUSTOMER_RANK.some((opt) => opt.id === (searchParams.get("custBy") || "growth"))
    ? searchParams.get("custBy") || "growth"
    : "growth";
  const category = searchParams.get("category") || "all";
  const custState = searchParams.get("custState") || "all";

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [custData, setCustData] = useState<any>(null);
  const [custLoading, setCustLoading] = useState(true);
  const [custError, setCustError] = useState<string | null>(null);

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      const isDefault =
        !value ||
        value === "all" ||
        (key === "by" && value === "sales") ||
        (key === "custBy" && value === "growth");
      if (isDefault) params.delete(key);
      else params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  const setList = useCallback(
    (key: string, values: string[]) => {
      const params = new URLSearchParams(searchParams.toString());
      if (key === "productLine") params.delete("line");
      setCsvParam(params, key, values);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    const params = new URLSearchParams(suffix.charAt(0) === "?" ? suffix.slice(1) : suffix);
    params.set("dir", "asc");
    if (by && by !== "sales") params.set("by", by);
    if (vendor !== "all") params.set("vendor", vendor);
    const qs = params.toString();
    setLoading(true);
    setError(null);
    fetch("/api/top-products" + (qs ? "?" + qs : ""))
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
  }, [year, month, suffix, by, vendor]);

  useEffect(() => {
    const params = new URLSearchParams(suffix.charAt(0) === "?" ? suffix.slice(1) : suffix);
    params.set("dir", "asc");
    if (custBy && custBy !== "sales") params.set("custBy", custBy);
    if (category !== "all") params.set("category", category);
    if (custState !== "all") params.set("custState", custState);
    const qs = params.toString();
    setCustLoading(true);
    setCustError(null);
    fetch("/api/top-customers" + (qs ? "?" + qs : ""))
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) setCustError(d.error);
        else setCustData(d);
        setCustLoading(false);
      })
      .catch((err) => {
        setCustError(err.message || "Failed to fetch data");
        setCustLoading(false);
      });
  }, [year, month, suffix, custBy, category, custState]);

  const products = data?.products || [];
  const customers = custData?.customers || [];
  const rankLabel = (PRODUCT_RANK.filter((opt) => opt.id === by)[0] || PRODUCT_RANK[0]).label;
  const custRankLabel = (CUSTOMER_RANK.filter((opt) => opt.id === custBy)[0] || CUSTOMER_RANK[0]).label;
  const chartRows = products.slice(0, 12).map((row: any) => ({
    ...row,
    label: clip(row.product, 14),
    rankValue: rankValue(row, by),
  }));
  const customerRows = customers.slice(0, 12).map((row: any) => ({
    ...row,
    label: clip(row.name, 22),
    rankValue: rankValue(row, custBy),
  }));

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-1">Bottom Products/Customers</h1>
      <p className="text-sm text-m-text-muted mb-6">Rank the lowest SKUs by the metric that matters, then slice by line, price group, or vendor.</p>

      <div className="flex flex-wrap items-end gap-3 mb-4">
        <FilterMultiSelect title="Product Line" values={productLines} options={data?.productLines || []} allLabel="All product lines" countNoun="lines" searchPlaceholder="Search product lines" onChange={(v) => setList("productLine", v)} />
        <FilterMultiSelect title="Price Group" values={priceGroups} options={data?.priceGroups || []} allLabel="All price groups" countNoun="groups" searchPlaceholder="Search price groups" onChange={(v) => setList("priceGroup", v)} />
        <FilterSelect title="Vendor" value={vendor} options={data?.vendors || []} allLabel="All vendors" onChange={(v) => setParam("vendor", v)} />
      </div>
      <RankToggles options={PRODUCT_RANK} value={by} onChange={(id) => setParam("by", id)} />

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
        <ChartContainer title={"Bottom 12 by " + rankLabel}>
          <p className="text-[10px] text-m-text-muted mb-2">
            Hits = unique invoices. GP% ranks products with at least $1,000 in sales. Click a bar for invoice lines.
          </p>
          <RankedBars
            rows={chartRows}
            by={by}
            rankLabel={rankLabel}
            yWidth={118}
            tooltip={<ProductTooltip />}
            onSelect={(row) => row.product && go({ metric: "lines", product: row.product })}
            loading={loading}
          />
        </ChartContainer>
      )}

      <h2 className="text-2xl font-bold text-white mt-10 mb-1">Bottom Customers</h2>
      <p className="text-sm text-m-text-muted mb-6">Same ranked view for the weakest accounts, sliced by category and ship-to state.</p>

      <div className="flex flex-wrap items-end gap-3 mb-4">
        <FilterSelect title="Category" value={category} options={custData?.categories || []} allLabel="All categories" onChange={(v) => setParam("category", v)} />
        <FilterSelect title="State" value={custState} options={custData?.states || []} allLabel="All states" onChange={(v) => setParam("custState", v)} />
      </div>
      <RankToggles options={CUSTOMER_RANK} value={custBy} onChange={(id) => setParam("custBy", id)} />

      {custError ? (
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{custError}</p>
        </div>
      ) : custLoading && !custData ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
        </div>
      ) : (
        <ChartContainer title={"Bottom 12 by " + custRankLabel}>
          <p className="text-[10px] text-m-text-muted mb-2">
            Lowest variance YoY is the largest dollar drop vs {custData?.vsLabel === "LMTD" ? "this month last year" : "the same span last year"}.
            GP% ranks accounts with at least $1,000 in sales. Click a bar for invoices.
          </p>
          <RankedBars
            rows={customerRows}
            by={custBy}
            rankLabel={custRankLabel}
            yWidth={168}
            tooltip={<CustomerTooltip />}
            onSelect={(row) => {
              if (!row.cust) return;
              const query: any = { metric: "invoices", cust: row.cust };
              if (custState !== "all") query.state = custState;
              go(query);
            }}
            loading={custLoading}
          />
        </ChartContainer>
      )}
    </div>
  );
}
