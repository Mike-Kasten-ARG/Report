"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { compactMoney } from "../OpenOrderControls";
import { formatMoney } from "../../lib/format/display";
import { UiEmpty, UiLoading } from "../UiStates";
import { Mikes360Retry } from "./shell";
import {
  CUSTOMER_VARIANCE_PRODUCT_DISPLAY_LIMIT,
  displayVarianceRows,
  varianceToneCounts,
  type CustomerVarianceDirection,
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

function toneClass(direction: CustomerVarianceDirection) {
  if (direction === "down") return "text-red-400";
  if (direction === "up") return "text-green-400";
  return "text-m-text-muted";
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
  empty,
  kind,
  hrefFor,
  currentLabel,
  priorLabel,
}: {
  rows: CustomerVarianceRow[];
  empty: string;
  kind: "product" | "line";
  hrefFor?: (row: CustomerVarianceRow) => string;
  currentLabel: string;
  priorLabel: string;
}) {
  const [tone, setTone] = useState<CustomerVarianceTone>("all");
  const [sortKey, setSortKey] = useState<CustomerVarianceSortKey | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(0);
  const pageSize = 15;

  const counts = useMemo(
    function () {
      return varianceToneCounts(rows);
    },
    [rows]
  );

  const filtered = useMemo(
    function () {
      return displayVarianceRows(rows, {
        tone: tone,
        sortKey: sortKey,
        sortDir: sortDir,
        limit: kind === "product" ? CUSTOMER_VARIANCE_PRODUCT_DISPLAY_LIMIT : null,
      });
    },
    [rows, tone, sortKey, sortDir, kind]
  );

  useEffect(
    function () {
      setPage(0);
    },
    [tone, sortKey, sortDir, rows]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice(page * pageSize, (page + 1) * pageSize);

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
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {(
          [
            { id: "all", label: "All (" + counts.all + ")" },
            { id: "down", label: "Down (" + counts.down + ")" },
            { id: "up", label: "Up (" + counts.up + ")" },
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
        <span className="text-[11px] text-m-text-muted ml-auto">Top downs first · click headers to sort</span>
      </div>
      {!filtered.length ? (
        <UiEmpty>{empty}</UiEmpty>
      ) : (
        <>
          <div className="overflow-x-auto table-scroll">
            <table className="w-full text-sm min-w-[40rem]">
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
                      <td className={"px-3 py-2 text-right whitespace-nowrap font-medium " + toneClass(row.direction)}>
                        {signedMoney(row.delta)}
                      </td>
                      <td className={"px-3 py-2 text-right whitespace-nowrap font-medium " + toneClass(row.direction)}>
                        {signedPct(row.pct)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
            {" · Line amount"}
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
              <p className={"text-xl font-semibold mt-1 " + toneClass(direction)}>{signedMoney(total.delta)}</p>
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
              <p className={"text-3xl font-semibold tracking-tight mt-1 " + toneClass(direction)}>
                {signedPct(total.pct)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <div>
              <h3 className="text-sm font-medium text-white mb-1">Products they are down on</h3>
              <p className="text-[11px] text-m-text-muted mb-3">SKU · $ and % vs {period.priorLabel}.</p>
              <VarianceTable
                kind="product"
                rows={data.products}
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
              <h3 className="text-sm font-medium text-white mb-1">Product lines they are down on</h3>
              <p className="text-[11px] text-m-text-muted mb-3">Rolled from the same invoice lines.</p>
              <VarianceTable
                kind="line"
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
