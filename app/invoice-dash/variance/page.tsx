"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ChartContainer from "../../components/ChartContainer";
import { overlayAskSalesmanHref } from "../../lib/ask/display";
import { withRowTenant } from "../../lib/combinedChartLabel";
import { dashHref } from "../../lib/dashHref";
import { useDemoMode } from "../../lib/demo/useDemoMode";
import {
  filterVarianceRows,
  formatVariancePct,
  parseVarianceBy,
  parseVarianceCompare,
  parseVarianceSearch,
  sortVarianceRows,
  varianceToneClass,
  type InvoiceVarianceBreakdown,
  type InvoiceVarianceRow,
  type VarianceBy,
  type VarianceCompare,
  type VarianceSortDir,
  type VarianceSortKey,
} from "../../lib/invoiceDashVariance";
import { WhyDownChip } from "../../components/WhyDownChip";
import { whyDownContextFromFilters } from "../../lib/bi/whyDown";
import { formatMoney } from "../../lib/format/display";
import { invoiceSalesmanDrillValue } from "../../lib/salesmanFilterUi";
import { useInvoiceQuery } from "../../lib/useInvoiceQuery";
import { UiError } from "../../components/UiStates";

function compactMoney(n: number) {
  return formatMoney(n, { compact: true, empty: "$0" });
}

function varianceRowKey(row: InvoiceVarianceRow) {
  return row.tenantTag ? String(row.tenantTag) + "|" + row.id : row.id;
}

function Pill({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "px-3 py-1.5 rounded text-sm border transition-colors " +
        (active
          ? "bg-m-accent text-m-on-accent border-m-accent"
          : "bg-m-card text-m-text border-m-border hover:text-white hover:border-m-accent/50")
      }
    >
      {label}
    </button>
  );
}

function SortTh({
  label,
  column,
  sortKey,
  sortDir,
  align,
  onSort,
}: {
  label: string;
  column: VarianceSortKey;
  sortKey: VarianceSortKey | "default";
  sortDir: VarianceSortDir;
  align?: "left" | "right";
  onSort: (key: VarianceSortKey) => void;
}) {
  const active = sortKey === column;
  return (
    <th className={(align === "right" ? "text-right" : "text-left") + " px-3 py-2 font-medium"}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className={"inline-flex items-center gap-1 " + (active ? "text-white" : "text-m-text-muted hover:text-white")}
      >
        {label}
        <span className="text-[10px]">{active ? (sortDir === "asc" ? "↑" : "↓") : ""}</span>
      </button>
    </th>
  );
}

function MiniRows({
  title,
  rows,
  hrefFor,
}: {
  title: string;
  rows: InvoiceVarianceRow[];
  hrefFor: (row: InvoiceVarianceRow) => string;
}) {
  if (!rows.length) {
    return <p className="text-xs text-m-text-muted">{title}: none in this window.</p>;
  }
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-m-text-muted mb-1">{title}</p>
      <table className="w-full text-xs">
        <tbody>
          {rows.map(function (row) {
            return (
              <tr key={row.id} className="border-t border-m-border/60">
                <td className="py-1 pr-2">
                  <Link href={hrefFor(row)} className="text-white hover:text-m-accent">
                    {row.name}
                  </Link>
                </td>
                <td className={"py-1 text-right " + varianceToneClass(row.delta, row.pct)}>{formatVariancePct(row.pct)}</td>
                <td className={"py-1 pl-3 text-right " + varianceToneClass(row.delta, row.pct)}>{compactMoney(row.delta)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function InvoiceVariancePage() {
  const query = useInvoiceQuery();
  const { enabled: demoMode } = useDemoMode();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const compare = parseVarianceCompare(searchParams.get("compare"));
  const by = parseVarianceBy(searchParams.get("by"));
  const q = parseVarianceSearch(searchParams.get("q") || searchParams.get("customer"));
  const [qDraft, setQDraft] = useState(q);
  const lastWrittenQ = useRef(q);
  const [rows, setRows] = useState<InvoiceVarianceRow[]>([]);
  const [windows, setWindows] = useState<{ currentLabel?: string; priorLabel?: string; vsLabel?: string } | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<VarianceSortKey | "default">("default");
  const [sortDir, setSortDir] = useState<VarianceSortDir>("asc");
  const [openId, setOpenId] = useState<string | null>(null);
  const [breakdowns, setBreakdowns] = useState<Record<string, InvoiceVarianceBreakdown | { error: string }>>({});

  const setParam = useCallback(
    function (key: string, value: string) {
      const params = new URLSearchParams(searchParams.toString());
      params.set(key, value);
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(
    function () {
      if (q === lastWrittenQ.current) return;
      lastWrittenQ.current = q;
      setQDraft(q);
    },
    [q]
  );

  useEffect(
    function () {
      const handle = window.setTimeout(function () {
        const next = parseVarianceSearch(qDraft);
        if (next === lastWrittenQ.current) return;
        lastWrittenQ.current = next;
        const params = new URLSearchParams(searchParams.toString());
        if (next) {
          params.set("q", next);
          params.delete("customer");
        } else {
          params.delete("q");
          params.delete("customer");
        }
        const qs = params.toString();
        router.replace(qs ? pathname + "?" + qs : pathname);
      }, 250);
      return function () {
        window.clearTimeout(handle);
      };
    },
    [pathname, qDraft, router, searchParams]
  );

  useEffect(
    function () {
      const ac = new AbortController();
      setLoading(true);
      setError(null);
      setOpenId(null);
      setBreakdowns({});
      const join = query.suffix ? "&" : "?";
      const qSuffix = q ? "&q=" + encodeURIComponent(q) : "";
      fetch("/api/invoice/variance" + query.suffix + join + "compare=" + compare + "&by=" + by + qSuffix, {
        signal: ac.signal,
      })
        .then(function (r) {
          return r.json();
        })
        .then(function (d) {
          if (ac.signal.aborted) return;
          if (d && d.error) {
            setError(d.error);
            setRows([]);
            setWindows(null);
            setLoading(false);
            return;
          }
          setRows(Array.isArray(d.rows) ? d.rows : []);
          setWindows(d.windows || null);
          setTruncated(!!d.truncated);
          setLoading(false);
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          setError(err && err.message ? err.message : "Failed to load variance");
          setLoading(false);
        });
      return function () {
        ac.abort();
      };
    },
    [query.suffix, compare, by, q]
  );

  const sorted = useMemo(
    function () {
      return filterVarianceRows(sortVarianceRows(rows, sortKey, sortDir), qDraft);
    },
    [rows, sortKey, sortDir, qDraft]
  );

  function onSort(column: VarianceSortKey) {
    if (sortKey === column) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
      return;
    }
    setSortKey(column);
    setSortDir(column === "name" ? "asc" : column === "pct" || column === "delta" ? "asc" : "desc");
  }

  function toggleRow(row: InvoiceVarianceRow) {
    const key = varianceRowKey(row);
    if (openId === key) {
      setOpenId(null);
      return;
    }
    setOpenId(key);
    if (breakdowns[key]) return;
    const join = query.suffix ? "&" : "?";
    const tenantQ = by === "customer" && row.tenantTag ? "&tenantTag=" + encodeURIComponent(row.tenantTag) : "";
    fetch(
      "/api/invoice/variance/breakdown" +
        query.suffix +
        join +
        "compare=" +
        compare +
        "&by=" +
        by +
        "&id=" +
        encodeURIComponent(row.id) +
        tenantQ
    )
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        setBreakdowns(function (prev) {
          const next = Object.assign({}, prev);
          if (d && d.error) next[key] = { error: String(d.error) };
          else {
            next[key] = {
              products: Array.isArray(d.products) ? d.products : [],
              productLines: Array.isArray(d.productLines) ? d.productLines : [],
            };
          }
          return next;
        });
      })
      .catch(function (err) {
        setBreakdowns(function (prev) {
          const next = Object.assign({}, prev);
          next[key] = { error: err && err.message ? err.message : "Breakdown failed" };
          return next;
        });
      });
  }

  const filters = {
    year: query.year,
    month: query.month,
    salesman: query.salesman,
    branch: query.branch,
    productLine: query.productLine,
    priceGroup: query.priceGroup,
  };

  function entityHref(row: InvoiceVarianceRow) {
    if (by === "customer") {
      return dashHref("/mikes-360/customer", filters, { customer: row.id });
    }
    const href = dashHref(
      "/mikes-360/salesman",
      { ...filters, salesman: invoiceSalesmanDrillValue(row) || row.id },
      undefined
    );
    return demoMode ? overlayAskSalesmanHref(href) : href;
  }

  function invoiceHref(row: InvoiceVarianceRow) {
    if (by === "customer") {
      return dashHref(
        "/invoice-dash/drilldown",
        filters,
        withRowTenant({ metric: "invoices", cust: row.id }, row)
      );
    }
    const href = dashHref(
      "/invoice-dash/drilldown",
      { ...filters, salesman: invoiceSalesmanDrillValue(row) || row.id },
      withRowTenant({ metric: "invoices" }, row)
    );
    return demoMode ? overlayAskSalesmanHref(href) : href;
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-2">Invoice Variance</h1>
      <p className="text-sm text-m-text-muted mb-4">
        Merchandise $ by salesman and customer. {compare === "mom" ? "Month over month" : "Year over year"} · red downs
        expand into product and product-line mix. Downs sort first.
      </p>

      <div className="flex flex-wrap items-end gap-4 mb-4">
        <div className="flex flex-wrap gap-2">
          <Pill active={compare === "mom"} label="MoM" onClick={() => setParam("compare", "mom")} />
          <Pill active={compare === "yoy"} label="YoY" onClick={() => setParam("compare", "yoy")} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Pill active={by === "salesman"} label="Salesman" onClick={() => setParam("by", "salesman")} />
          <Pill active={by === "customer"} label="Customer" onClick={() => setParam("by", "customer")} />
        </div>
        <label className="flex min-w-[16rem] max-w-sm flex-1 flex-col gap-1 text-[10px] uppercase tracking-wide text-m-text-muted">
          {by === "customer" ? "Find customer" : "Find salesman"}
          <input
            type="search"
            value={qDraft}
            onChange={function (e) {
              setQDraft(e.target.value);
            }}
            placeholder={by === "customer" ? "Search customer name or number" : "Search salesman"}
            className="min-h-11 rounded-lg border border-m-border bg-m-dark px-3 py-2 text-sm text-m-text normal-case tracking-normal focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/25"
            aria-label={by === "customer" ? "Search customer name or number" : "Search salesman"}
            data-testid="invoice-variance-search"
            autoComplete="off"
          />
        </label>
        {windows ? (
          <p className="text-xs text-m-text-muted">
            {windows.currentLabel} vs {windows.priorLabel}
            {windows.vsLabel ? " · " + windows.vsLabel : ""}
          </p>
        ) : null}
        {sorted.some(function (row) {
          return row.down;
        }) ? (
          <WhyDownChip
            context={whyDownContextFromFilters("invoice-variance", "invoice_sales", compare, filters, {
              label: "Invoice variance",
              currentLabel: windows && windows.currentLabel ? windows.currentLabel : undefined,
              priorLabel: windows && windows.priorLabel ? windows.priorLabel : undefined,
              delta: -1,
            })}
          />
        ) : null}
      </div>

      {error ? (
        <div className="mb-6">
          <UiError error={error} />
        </div>
      ) : null}

      <ChartContainer title={by === "customer" ? "Variance by customer" : "Variance by salesman"} loading={false}>
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-sm">
            <colgroup>
              <col className="w-8" />
              <col className="w-[28%]" />
              <col />
              <col />
              <col />
              <col className="w-[4.5rem]" />
              <col className="w-[5.5rem]" />
            </colgroup>
            <thead className="text-[10px] uppercase tracking-wide text-m-text-muted border-b border-m-border">
              <tr>
                <th className="w-8 px-2 py-2" />
                <SortTh label={by === "customer" ? "Customer" : "Salesman"} column="name" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
                <SortTh label={windows?.currentLabel || "Current"} column="current" sortKey={sortKey} sortDir={sortDir} align="right" onSort={onSort} />
                <SortTh label={windows?.priorLabel || "Prior"} column="prior" sortKey={sortKey} sortDir={sortDir} align="right" onSort={onSort} />
                <SortTh label="$ Δ" column="delta" sortKey={sortKey} sortDir={sortDir} align="right" onSort={onSort} />
                <SortTh label="%" column="pct" sortKey={sortKey} sortDir={sortDir} align="right" onSort={onSort} />
                <SortTh label="Invoices" column="invoices" sortKey={sortKey} sortDir={sortDir} align="right" onSort={onSort} />
              </tr>
            </thead>
            <tbody>
              {loading && !sorted.length
                ? [0, 1, 2, 3, 4, 5].map(function (i) {
                    return (
                      <tr key={"sk-" + i} className="border-b border-m-border/50">
                        <td colSpan={7} className="px-3 py-3">
                          <div className="h-3 bg-m-border/40 rounded animate-pulse" />
                        </td>
                      </tr>
                    );
                  })
                : null}
              {!loading && !sorted.length && !error ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-sm text-m-text-muted">
                    {parseVarianceSearch(qDraft)
                      ? "No " +
                        (by === "customer" ? "customer" : "salesman") +
                        " variance matching “" +
                        parseVarianceSearch(qDraft) +
                        "”."
                      : "No salesman or customer variance for this filter."}
                  </td>
                </tr>
              ) : null}
              {sorted.map(function (row) {
                const rowKey = varianceRowKey(row);
                const open = openId === rowKey;
                const breakdown = breakdowns[rowKey];
                return (
                  <VarianceBody
                    key={rowKey}
                    row={row}
                    open={open}
                    breakdown={breakdown}
                    by={by}
                    compare={compare}
                    entityHref={entityHref(row)}
                    invoiceHref={invoiceHref(row)}
                    filters={filters}
                    onToggle={() => toggleRow(row)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
        {parseVarianceSearch(qDraft) ? (
          <p className="text-[10px] text-m-text-muted mt-3">
            Showing {sorted.length} {by === "customer" ? "customer" : "salesman"}
            {sorted.length === 1 ? "" : "s"} matching “{parseVarianceSearch(qDraft)}”.
            {truncated ? " More accounts may match — try a tighter name or number." : ""}
          </p>
        ) : truncated ? (
          <p className="text-[10px] text-m-text-muted mt-3">
            Showing the worst downs first, then remaining movers. Type a customer name or number, or narrow the sidebar
            filter.
          </p>
        ) : null}
      </ChartContainer>
    </div>
  );
}

function VarianceBody({
  row,
  open,
  breakdown,
  by,
  compare,
  entityHref,
  invoiceHref,
  filters,
  onToggle,
}: {
  row: InvoiceVarianceRow;
  open: boolean;
  breakdown: InvoiceVarianceBreakdown | { error: string } | undefined;
  by: VarianceBy;
  compare: VarianceCompare;
  entityHref: string;
  invoiceHref: string;
  filters: Record<string, string>;
  onToggle: () => void;
}) {
  const tone = varianceToneClass(row.delta, row.pct);
  return (
    <>
      <tr className={(row.down ? "bg-red-950/10" : "") + " border-b border-m-border/50"}>
        <td className="px-2 py-2">
          <button
            type="button"
            onClick={onToggle}
            className="text-m-text-muted hover:text-white w-6"
            aria-expanded={open}
            title={row.down ? "Show product and product-line downs" : "Show product mix"}
          >
            {open ? "▾" : "▸"}
          </button>
        </td>
        <td className="px-2 py-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <Link href={entityHref} title={row.name} className="min-w-0 truncate text-white hover:text-m-accent">
              {row.name}
            </Link>
            {row.tenant ? <span className="shrink-0 text-[10px] text-m-text-muted">{row.tenant}</span> : null}
            {row.down ? <span className="shrink-0 text-[10px] uppercase tracking-wide text-red-400">Down</span> : null}
            {row.down ? (
              <WhyDownChip
                className="ml-1 min-h-11 shrink-0 text-[11px] font-medium text-red-300 hover:text-white"
                context={whyDownContextFromFilters("invoice-variance", "invoice_sales", compare, filters, {
                  label: row.name + " invoice sales",
                  current: row.current,
                  prior: row.prior,
                  delta: row.delta,
                  pct: row.pct,
                  currentLabel: undefined,
                  priorLabel: undefined,
                  entityKind: by,
                  entityId: by === "salesman" ? invoiceSalesmanDrillValue(row) || row.id : row.id,
                  entityName: row.name,
                  customer: by === "customer" ? row.id : undefined,
                  salesman: by === "salesman" ? invoiceSalesmanDrillValue(row) || row.id : undefined,
                })}
              />
            ) : null}
            <Link href={invoiceHref} className="shrink-0 text-[10px] text-m-text-muted hover:text-m-accent">
              Invoices
            </Link>
          </div>
        </td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-white">{compactMoney(row.current)}</td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-m-text-muted">{compactMoney(row.prior)}</td>
        <td className={"whitespace-nowrap px-2 py-1.5 text-right tabular-nums " + tone}>{compactMoney(row.delta)}</td>
        <td className={"whitespace-nowrap px-2 py-1.5 text-right tabular-nums font-medium " + tone}>{formatVariancePct(row.pct)}</td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-m-text-muted">{row.invoices.toLocaleString("en-US")}</td>
      </tr>
      {open ? (
        <tr className="border-b border-m-border/50 bg-m-dark/40">
          <td colSpan={7} className="px-8 py-3">
            {!breakdown ? <p className="text-xs text-m-text-muted">Loading product mix…</p> : null}
            {breakdown && "error" in breakdown ? <p className="text-xs text-red-300">{breakdown.error}</p> : null}
            {breakdown && !("error" in breakdown) ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <MiniRows
                  title="Product-line downs"
                  rows={breakdown.productLines}
                  hrefFor={function (line) {
                    return dashHref("/mikes-360/product-line", filters, { productLine: line.id });
                  }}
                />
                <MiniRows
                  title="Product downs"
                  rows={breakdown.products}
                  hrefFor={function (prod) {
                    return dashHref(
                      "/invoice-dash/drilldown",
                      filters,
                      withRowTenant({ metric: "lines", product: prod.id }, prod)
                    );
                  }}
                />
              </div>
            ) : null}
            {!row.down ? (
              <p className="text-[10px] text-m-text-muted mt-2">
                {compare.toUpperCase()} is up or flat. Mix is still available; downs are highlighted in red.
              </p>
            ) : null}
            <p className="sr-only">
              {by} {row.id}
            </p>
          </td>
        </tr>
      ) : null}
    </>
  );
}
