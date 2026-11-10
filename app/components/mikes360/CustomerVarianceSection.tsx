"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { compactMoney } from "../OpenOrderControls";
import { formatMoney } from "../../lib/format/display";
import { UiEmpty, UiLoading } from "../UiStates";
import { Mikes360Retry } from "./shell";
import {
  customerVarianceToneClass,
  filterVarianceRows,
  tableOverflowsHorizontally,
  VARIANCE_OVERFLOW_HINT,
  varianceListFootnote,
  varianceListTitle,
  varianceRowsForView,
  varianceTabChipLabel,
  type CustomerVarianceCoverage,
  type CustomerVariancePayload,
  type CustomerVarianceRow,
  type CustomerVarianceSortKey,
  type CustomerVarianceTone,
} from "../../lib/mikes360/customerVariance";
import { mikes360Href } from "../../lib/mikes360/href";

type Filters = {
  year?: string;
  month?: string;
  salesman?: string;
  branch?: string;
  tenant?: string;
};

function money(n: number) {
  return formatMoney(n, { compact: false, digits: 0, empty: "$0" });
}

function signedMoney(n: number) {
  const value = Number(n) || 0;
  if (value > 0) return "+" + money(value);
  return money(value);
}

function signedPct(pct: number | null) {
  if (pct == null || !Number.isFinite(pct)) return "—";
  return (pct > 0 ? "+" : "") + pct.toFixed(1) + "%";
}

function coverageNote(coverage: CustomerVarianceCoverage | null | undefined) {
  if (!coverage) return "";
  const parts = ["Account total is invoice-header merchandise for these dates."];
  const filtered = coverage.productLine || coverage.priceGroup;
  if (filtered) {
    const scope = [coverage.productLine ? "product line " + coverage.productLine : "", coverage.priceGroup ? "price group " + coverage.priceGroup : ""]
      .filter(Boolean)
      .join(" · ");
    parts.push("Product-line rollup is limited to " + scope + ".");
  }
  if (Math.abs(coverage.excludedYtd) >= 0.5 || Math.abs(coverage.excludedLytd) >= 0.5 || coverage.excludedInvoices !== 0) {
    const gap = filtered
      ? "That rollup is " +
        compactMoney(coverage.lineYtd) +
        " across " +
        coverage.lineInvoices +
        " invoices. Invoice headers for the account stay " +
        compactMoney(coverage.headerYtd) +
        " across " +
        coverage.headerInvoices +
        " invoices."
      : "Product lines sum to " +
        compactMoney(coverage.lineYtd) +
        " across " +
        coverage.lineInvoices +
        " invoices. " +
        compactMoney(coverage.excludedYtd) +
        " this period and " +
        compactMoney(coverage.excludedLytd) +
        " last period sit on " +
        coverage.excludedInvoices +
        " invoices with no matching lines.";
    parts.push(gap);
  }
  if (coverage.skuListShort) {
    parts.push(
      "The SKU list sums to " +
        compactMoney(coverage.skuListYtd) +
        ", short of the product-line total " +
        compactMoney(coverage.lineYtd) +
        "."
    );
  }
  if (coverage.skuShown < coverage.skuRows) {
    parts.push(
      "SKU table shows " +
        coverage.skuShown +
        " of " +
        coverage.skuRows +
        ". Omitted SKUs are " +
        compactMoney(coverage.omittedYtd) +
        " and stay in the product-line total."
    );
  }
  return parts.join(" ");
}

function querySuffix(filters?: Filters) {
  const params = new URLSearchParams();
  if (filters && filters.year && filters.year !== "all") params.set("year", filters.year);
  if (filters && filters.month && filters.month !== "all") params.set("month", filters.month);
  if (filters && filters.salesman && filters.salesman !== "all") params.set("salesman", filters.salesman);
  if (filters && filters.branch && filters.branch !== "all") params.set("branch", filters.branch);
  if (filters && filters.tenant && filters.tenant !== "all") params.set("tenant", filters.tenant);
  const qs = params.toString();
  return qs ? "?" + qs : "";
}

function VarianceTable({
  rows,
  downRows,
  upRows,
  allTotal,
  downTotal,
  upTotal,
  empty,
  kind,
  hrefFor,
  currentLabel,
  priorLabel,
  blurb,
}: {
  rows: CustomerVarianceRow[];
  downRows?: CustomerVarianceRow[];
  upRows?: CustomerVarianceRow[];
  allTotal?: number;
  downTotal?: number;
  upTotal?: number;
  empty: string;
  kind: "product" | "line";
  hrefFor?: (row: CustomerVarianceRow) => string;
  currentLabel: string;
  priorLabel: string;
  blurb: string;
}) {
  const [tone, setTone] = useState<CustomerVarianceTone>("all");
  const [sortKey, setSortKey] = useState<CustomerVarianceSortKey | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(0);
  const pageSize = 15;

  const filtered = useMemo(
    function () {
      const scoped =
        tone === "down" ? downRows || filterVarianceRows(rows, "down") : tone === "up" ? upRows || filterVarianceRows(rows, "up") : rows;
      return varianceRowsForView(scoped, tone, sortKey, sortDir);
    },
    [rows, downRows, upRows, tone, sortKey, sortDir]
  );

  useEffect(
    function () {
      setPage(0);
    },
    [tone, sortKey, sortDir, rows, downRows, upRows]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const downCount = downRows ? downRows.length : filterVarianceRows(rows, "down").length;
  const upCount = upRows ? upRows.length : filterVarianceRows(rows, "up").length;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(
    function () {
      const el = scrollRef.current;
      if (!el) {
        setOverflows(false);
        return;
      }
      function apply() {
        setOverflows(tableOverflowsHorizontally(el));
      }
      apply();
      if (typeof ResizeObserver === "undefined") {
        window.addEventListener("resize", apply);
        return function () {
          window.removeEventListener("resize", apply);
        };
      }
      const ro = new ResizeObserver(apply);
      ro.observe(el);
      const table = el.querySelector("table");
      if (table) ro.observe(table);
      window.addEventListener("resize", apply);
      return function () {
        ro.disconnect();
        window.removeEventListener("resize", apply);
      };
    },
    [paged.length, page, currentLabel, priorLabel, kind]
  );

  function toggleSort(key: CustomerVarianceSortKey) {
    if (sortKey === key) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
      return;
    }
    setSortKey(key);
    setSortDir(key === "label" || key === "sku" || key === "productLine" ? "asc" : "asc");
    if (key === "delta" || key === "pct") setSortDir("asc");
    else if (key === "ytd" || key === "lytd") setSortDir("desc");
  }

  function sortMark(key: CustomerVarianceSortKey) {
    if (sortKey !== key) return "";
    return sortDir === "asc" ? " ↑" : " ↓";
  }

  const columns: { key: CustomerVarianceSortKey; label: string; align?: "left" | "right" }[] = [
    { key: kind === "product" ? "sku" : "label", label: kind === "product" ? "SKU" : "Product line" },
    ...(kind === "product" ? [{ key: "productLine" as const, label: "Line" }] : []),
    { key: "ytd", label: currentLabel, align: "right" },
    { key: "lytd", label: priorLabel, align: "right" },
    { key: "delta", label: "$ var", align: "right" },
    { key: "pct", label: "% var", align: "right" },
  ];

  return (
    <div>
      <h3 className="text-sm font-medium text-white mb-1">{varianceListTitle(kind, tone)}</h3>
      <p className="text-[11px] text-m-text-muted mb-3">{blurb}</p>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {(
          [
            { id: "all", label: varianceTabChipLabel("all", rows.length, allTotal) },
            { id: "down", label: varianceTabChipLabel("down", downCount, downTotal) },
            { id: "up", label: varianceTabChipLabel("up", upCount, upTotal) },
          ] as { id: CustomerVarianceTone; label: string }[]
        ).map(function (chip) {
          const active = tone === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={function () {
                setTone(chip.id);
              }}
              className={
                "rounded-full px-3 py-1 text-[11px] uppercase tracking-wide border " +
                (active
                  ? chip.id === "down"
                    ? "border-red-400/60 bg-red-500/15 text-red-200"
                    : chip.id === "up"
                      ? "border-green-400/60 bg-green-500/15 text-green-200"
                      : "border-m-accent/60 bg-m-accent/15 text-white"
                  : "border-m-border text-m-text-muted hover:text-white")
              }
            >
              {chip.label}
            </button>
          );
        })}
        <span className="text-[11px] text-m-text-muted ml-auto">{varianceListFootnote(tone, sortKey != null)}</span>
      </div>
      {!filtered.length ? (
        <UiEmpty>{empty}</UiEmpty>
      ) : (
        <>
          <ul className="md:hidden space-y-2" data-testid="variance-cards">
            {paged.map(function (row) {
              const href = hrefFor ? hrefFor(row) : "";
              const title = kind === "product" ? row.sku || row.label : row.label;
              return (
                <li
                  key={row.key}
                  className={
                    "rounded-lg border border-m-border px-3 py-2 " +
                    (row.direction === "down"
                      ? "bg-red-500/[0.06]"
                      : row.direction === "up"
                        ? "bg-green-500/[0.05]"
                        : "")
                  }
                >
                  <p className="font-medium text-white">
                    {href ? (
                      <Link href={href} className="text-m-accent hover:text-white">
                        {title}
                      </Link>
                    ) : (
                      title
                    )}
                  </p>
                  {kind === "product" && row.description && row.description !== row.sku ? (
                    <p className="text-[11px] text-m-text-muted truncate">{row.description}</p>
                  ) : null}
                  {kind === "product" ? (
                    <p className="text-[11px] text-m-text-muted mt-0.5">{row.productLine || "—"}</p>
                  ) : null}
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <dt className="uppercase tracking-wide text-m-text-muted">{currentLabel}</dt>
                      <dd className="mt-0.5 tabular-nums text-white/90">{money(row.ytd)}</dd>
                    </div>
                    <div>
                      <dt className="uppercase tracking-wide text-m-text-muted">{priorLabel}</dt>
                      <dd className="mt-0.5 tabular-nums text-white/80">{money(row.lytd)}</dd>
                    </div>
                    <div>
                      <dt className="uppercase tracking-wide text-m-text-muted">$ var</dt>
                      <dd className={"mt-0.5 tabular-nums font-medium " + customerVarianceToneClass(row.direction)}>
                        {signedMoney(row.delta)}
                      </dd>
                    </div>
                    <div>
                      <dt className="uppercase tracking-wide text-m-text-muted">% var</dt>
                      <dd className={"mt-0.5 tabular-nums font-medium " + customerVarianceToneClass(row.direction)}>
                        {signedPct(row.pct)}
                      </dd>
                    </div>
                  </dl>
                </li>
              );
            })}
          </ul>
          <div className="hidden md:block">
            <div
              ref={scrollRef}
              className="overflow-x-auto table-scroll"
              tabIndex={0}
              role="region"
              aria-label={
                (kind === "product" ? "SKU variance" : "Product-line variance") +
                (overflows ? ". " + VARIANCE_OVERFLOW_HINT : "")
              }
            >
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-m-border">
                    {columns.map(function (col) {
                      return (
                        <th
                          key={col.key}
                          onClick={function () {
                            toggleSort(col.key);
                          }}
                          className={
                            "px-3 py-2 text-[11px] uppercase tracking-wide text-m-text-muted font-medium cursor-pointer hover:text-white whitespace-nowrap " +
                            (col.align === "right" ? "text-right" : "text-left")
                          }
                        >
                          {col.label}
                          {sortMark(col.key)}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {paged.map(function (row) {
                    const href = hrefFor ? hrefFor(row) : "";
                    const label =
                      kind === "product" ? (
                        <span>
                          <span className="font-medium text-white">{row.sku || row.label}</span>
                          {row.description && row.description !== row.sku ? (
                            <span className="block text-[11px] text-m-text-muted truncate max-w-[18rem]">
                              {row.description}
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        row.label
                      );
                    return (
                      <tr
                        key={row.key}
                        className={
                          "border-b border-m-border/60 " +
                          (row.direction === "down"
                            ? "bg-red-500/[0.06]"
                            : row.direction === "up"
                              ? "bg-green-500/[0.05]"
                              : "")
                        }
                      >
                        <td className="px-3 py-2 text-white/90">
                          {href ? (
                            <Link href={href} className="text-m-accent hover:text-white">
                              {label}
                            </Link>
                          ) : (
                            label
                          )}
                        </td>
                        {kind === "product" ? (
                          <td className="px-3 py-2 text-white/80 whitespace-nowrap">{row.productLine || "—"}</td>
                        ) : null}
                        <td className="px-3 py-2 text-right text-white/90 whitespace-nowrap">{money(row.ytd)}</td>
                        <td className="px-3 py-2 text-right text-white/80 whitespace-nowrap">{money(row.lytd)}</td>
                        <td className={"px-3 py-2 text-right whitespace-nowrap font-medium " + customerVarianceToneClass(row.direction)}>
                          {signedMoney(row.delta)}
                        </td>
                        <td className={"px-3 py-2 text-right whitespace-nowrap font-medium " + customerVarianceToneClass(row.direction)}>
                          {signedPct(row.pct)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {overflows ? <p className="text-[11px] text-m-text-muted mt-2">{VARIANCE_OVERFLOW_HINT}</p> : null}
          </div>
          {totalPages > 1 ? (
            <div className="flex justify-between items-center mt-3 gap-3">
              <span className="text-xs text-m-text-muted">
                Page {page + 1} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button type="button" className="ui-btn disabled:opacity-50" disabled={page === 0} onClick={function () { setPage(page - 1); }}>
                  Prev
                </button>
                <button
                  type="button"
                  className="ui-btn disabled:opacity-50"
                  disabled={page >= totalPages - 1}
                  onClick={function () {
                    setPage(page + 1);
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function CustomerVarianceSection({
  apiHref,
  filters,
  chrome = "360",
  enabled = true,
  onRetryCore,
}: {
  apiHref: string;
  filters?: Filters;
  chrome?: "360" | "crm";
  /** Wait until 360 core has finished so this scan does not compete with the peer-book query. */
  enabled?: boolean;
  onRetryCore?: () => void;
}) {
  const [data, setData] = useState<CustomerVariancePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const url = apiHref + (apiHref.indexOf("?") >= 0 ? "" : querySuffix(filters));

  useEffect(
    function () {
      if (!enabled) {
        setLoading(true);
        setError(null);
        return;
      }
      const ac = new AbortController();
      setLoading(true);
      setError(null);
      fetch(url, { signal: ac.signal })
        .then(function (r) {
          return r.json().then(function (body) {
            return { ok: r.ok, body: body };
          });
        })
        .then(function (res) {
          if (ac.signal.aborted) return;
          if (!res.ok || (res.body && res.body.error && !res.body.customerTotal)) {
            setError(String((res.body && res.body.error) || "Variance failed"));
            setData(null);
            setLoading(false);
            return;
          }
          setData(res.body);
          setLoading(false);
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          setError(err && err.message ? err.message : "Variance failed");
          setLoading(false);
        });
      return function () {
        ac.abort();
      };
    },
    [url, enabled, retryNonce]
  );

  function retryVariance() {
    setRetryNonce(function (n) {
      return n + 1;
    });
    if (onRetryCore) onRetryCore();
  }

  const total = data && data.customerTotal;
  const period = data && data.period;
  const direction = (total && total.direction) || "flat";
  const wrapClass =
    chrome === "crm"
      ? "ui-card mt-6 px-4 py-5"
      : "bg-m-card rounded-xl border p-5 mb-8 " +
        (direction === "down"
          ? "border-red-400/50 shadow-[0_0_0_1px_rgba(248,113,113,0.12)]"
          : direction === "up"
            ? "border-green-400/50 shadow-[0_0_0_1px_rgba(74,222,128,0.12)]"
            : "border-m-border");

  return (
    <section className={wrapClass} aria-labelledby="customer-variance-heading" data-testid="customer-variance">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Variance</p>
          <h2 id="customer-variance-heading" className="text-lg font-semibold text-white mt-1">
            {period ? period.currentKind + " vs prior-year " + period.currentKind : "YTD vs prior-year YTD"}
          </h2>
          {period ? (
            <p className="text-sm text-m-text-muted mt-1">
              <span className="text-white/80">{period.currentLabel}</span>
              <span className="mx-2 text-m-text-muted">vs</span>
              <span className="text-white/80">{period.priorLabel}</span>
            </p>
          ) : (
            <p className="text-sm text-m-text-muted mt-1">Invoice line amount for this customer. Periods labeled after load.</p>
          )}
        </div>
        {total ? (
          <p className="text-[11px] text-m-text-muted">
            {total.products} SKUs · {total.productLines} lines
            {total.invoices ? " · " + total.invoices + " YTD invoices" : ""}
            {" · Invoice headers"}
          </p>
        ) : null}
      </div>

      {error ? <Mikes360Retry label="variance" error={error} onRetry={retryVariance} /> : null}
      {loading && !data ? <UiLoading label="Loading variance" /> : null}

      {total && period ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
            <div className="rounded-lg border border-m-border bg-m-dark/40 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted">{period.currentLabel}</p>
              <p className="text-xl font-semibold text-white mt-1">{compactMoney(total.ytd)}</p>
            </div>
            <div className="rounded-lg border border-m-border bg-m-dark/40 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted">{period.priorLabel}</p>
              <p className="text-xl font-semibold text-white/80 mt-1">{compactMoney(total.lytd)}</p>
            </div>
            <div className="rounded-lg border border-m-border bg-m-dark/40 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted">$ variance</p>
              <p className={"text-xl font-semibold mt-1 " + customerVarianceToneClass(direction)}>{signedMoney(total.delta)}</p>
            </div>
            <div
              className={
                "rounded-lg border px-4 py-3 " +
                (direction === "down"
                  ? "border-red-400/40 bg-red-500/10"
                  : direction === "up"
                    ? "border-green-400/40 bg-green-500/10"
                    : "border-m-border bg-m-dark/40")
              }
            >
              <p className="text-[11px] uppercase tracking-wide text-m-text-muted">
                {direction === "down" ? "Down" : direction === "up" ? "Up" : "Flat"} vs prior-year {period.currentKind}
              </p>
              <p className={"text-3xl font-semibold tracking-tight mt-1 " + customerVarianceToneClass(direction)}>
                {signedPct(total.pct)}
              </p>
            </div>
          </div>

          {data.coverage ? (
            <p className="text-[11px] text-m-text-muted mb-4">{coverageNote(data.coverage)}</p>
          ) : null}

          <div className="grid grid-cols-1 min-[100rem]:grid-cols-2 gap-5">
            <div>
              <VarianceTable
                kind="product"
                blurb={"SKU · $ and % vs " + period.priorLabel + "."}
                rows={data.products}
                downRows={data.downProducts}
                upRows={data.upProducts}
                allTotal={data.coverage ? data.coverage.skuRows : undefined}
                downTotal={data.coverage ? data.coverage.skuDown : undefined}
                upTotal={data.coverage ? data.coverage.skuUp : undefined}
                currentLabel={period.currentKind}
                priorLabel={"PY " + period.currentKind}
                empty={
                  data.products.length
                    ? "No products match this filter."
                    : "No billed SKUs in this " + period.currentKind + " / prior-year window."
                }
                hrefFor={function (row) {
                  return mikes360Href("product", row.sku, filters);
                }}
              />
            </div>
            <div>
              <VarianceTable
                kind="line"
                blurb="Rolled from the same invoice lines."
                rows={data.productLines}
                currentLabel={period.currentKind}
                priorLabel={"PY " + period.currentKind}
                empty={
                  data.productLines.length
                    ? "No product lines match this filter."
                    : "No product-line activity in this window."
                }
                hrefFor={function (row) {
                  return mikes360Href("product-line", row.productLine || row.key, filters);
                }}
              />
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
