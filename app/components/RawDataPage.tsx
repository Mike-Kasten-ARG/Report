"use client";
// @ts-nocheck

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import DataTable from "./DataTable";
import { CardError } from "./chrome";
import {
  EXPORT_ROW_MAX,
  formatDrilldownTotal,
  formatMoney,
  formatPurchasingDrilldownCount,
  type DrilldownQuery,
} from "../lib/drilldown";
import { rowDrilldownQuery } from "../lib/rowDrilldown";
import { querySuffix } from "../lib/auth/tenantFilter";
import { useSelectedTenantId } from "../lib/useTenantScope";
import { datetimeEtColumnProps, formatDateColumn, orderNumColumnProps } from "../lib/format/datetime";
import { humanizeFieldLabel } from "../lib/format/labels";
import { formatWithUnit } from "../lib/format/display";
import { backorderStickyKeys, inventoryStickyKeys, isBackorderWideTable } from "../lib/tableLayout";

function formatCell(format: string | undefined, value: any, unit?: unknown) {
  let text = "";
  if (format === "money") text = value == null || value === "" ? "" : formatMoney(Number(value));
  else if (format === "date") text = formatDateColumn(value);
  else if (format === "number") text = value == null || value === "" ? "" : Number(value).toLocaleString("en-US");
  else text = value == null ? "" : String(value);
  return formatWithUnit(text, unit);
}

function drillColumnFit(col: { key?: string; label?: string; format?: string }) {
  if (col.format === "date") return datetimeEtColumnProps();
  const key = String(col.key || "").toLowerCase();
  const label = String(col.label || "").toLowerCase();
  if (key === "ordernum" || label === "order #") return orderNumColumnProps();
  return {};
}

function formatTotal(format: string | undefined, value: any) {
  return formatDrilldownTotal(format, value);
}

function withExport(href: string, format: string) {
  return href + (href.indexOf("?") >= 0 ? "&" : "?") + "format=" + format;
}

function safeBack(from: string, defaultBack: string) {
  if (
    from.startsWith("/invoice-dash") ||
    from.startsWith("/what-if") ||
    from.startsWith("/open-order-dash") ||
    from.startsWith("/ar-ap-dash") ||
    from.startsWith("/inventory-dash") ||
    from.startsWith("/purchasing-dash") ||
    from.startsWith("/operations-dash") ||
    from.startsWith("/returns-dash")
  ) {
    return from;
  }
  return defaultBack;
}

export default function RawDataPage({ defaultBack }: { defaultBack: string }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tenantId = useSelectedTenantId();
  const qs = searchParams.toString();
  const fetchSuffix = querySuffix(new URLSearchParams(qs), tenantId);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/drilldown${fetchSuffix}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.error) {
          setError(d.error);
          setData(null);
        } else {
          setData(d);
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Failed to fetch data");
        setLoading(false);
      });
  }, [fetchSuffix]);

  const backHref = safeBack(searchParams.get("from") || defaultBack, defaultBack);
  const page = parseInt(searchParams.get("page") || "0", 10) || 0;
  const pageSize = data?.pageSize || 50;
  const totalRows = data?.totalRows || 0;
  const totalPages = totalRows > 0 ? Math.ceil(totalRows / pageSize) : 0;
  const exportHref = `/api/drilldown/export${qs ? `?${qs}` : ""}`;
  const pageExportHref = exportHref + (exportHref.indexOf("?") >= 0 ? "&" : "?") + "scope=page";
  const pageRows = (data?.rows || []).length;
  const capped = totalRows > EXPORT_ROW_MAX;
  const allDetail =
    "All " +
    Number(totalRows).toLocaleString("en-US") +
    " matching records" +
    (capped ? ", capped at " + EXPORT_ROW_MAX.toLocaleString("en-US") + " rows" : "");

  const applySearch = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    const next = value.trim();
    if (next) params.set("q", next);
    else params.delete("q");
    params.delete("page");
    const nextQs = params.toString();
    router.replace(nextQs ? `${pathname}?${nextQs}` : pathname);
  };

  const goPage = (next: number) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next <= 0) params.delete("page");
    else params.set("page", String(next));
    const nextQs = params.toString();
    router.replace(nextQs ? `${pathname}?${nextQs}` : pathname);
  };

  const columns = useMemo(
    () =>
      (data?.columns || []).map((col: any) => ({
        key: col.key,
        label: col.label,
        uomKey: col.uomKey,
        hintKey: col.hintKey,
        minWidth: col.minWidth,
        format: (v: any, row?: Record<string, unknown>) =>
          formatCell(col.format, v, col.uomKey && row && !row.__total ? row[col.uomKey] : ""),
        total: col.total,
        ...drillColumnFit(col),
      })),
    [data]
  );
  const columnKeys = (columns || []).map((col: { key: string }) => col.key);
  const drillMeta = { dash: data?.dash, bo: data?.bo, grain: data?.grain, metric: data?.metric };
  const stickyKeys =
    data?.dash === "inventory"
      ? inventoryStickyKeys(columnKeys)
      : isBackorderWideTable(drillMeta)
        ? backorderStickyKeys(columnKeys)
        : [];
  const scrollLayout =
    data?.dash === "inventory" || isBackorderWideTable(drillMeta) || !data?.dash || data?.dash === "invoice" || data?.dash === "ap-paid";
  const searchQ = (searchParams.get("q") || "").trim();
  const [draftQ, setDraftQ] = useState(searchQ);
  const invoiceResults = !data?.dash || data.dash === "invoice";
  useEffect(
    function () {
      setDraftQ(searchQ);
    },
    [searchQ]
  );

  const rowDrilldown = (row: any): DrilldownQuery | null => {
    return rowDrilldownQuery(data, row);
  };

  if (loading)
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-m-accent"></div>
      </div>
    );

  if (error)
    return (
      <div>
        <Link href={backHref} className="text-sm text-m-text-muted hover:text-white">
          ← Back
        </Link>
        <h1 className="text-2xl font-bold text-white mt-4 mb-6">Raw Data</h1>
        <CardError error={error} />
      </div>
    );

  return (
    <div>
      <Link href={backHref} className="text-sm text-m-text-muted hover:text-white">
        ← Back
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3 mt-3 mb-1">
        <h1 className="text-2xl font-bold text-white">{data?.title || "Raw Data"}</h1>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Export">
          {[
            {
              label: "CSV · This page",
              detail: "The " + pageRows.toLocaleString("en-US") + " rows on this page",
              href: withExport(pageExportHref, "csv"),
            },
            {
              label: "Excel · This page",
              detail: "The " + pageRows.toLocaleString("en-US") + " rows on this page",
              href: pageExportHref,
            },
            {
              label: "CSV · All matching records",
              detail: allDetail,
              href: withExport(exportHref, "csv"),
            },
            {
              label: "Excel · All matching records",
              detail: allDetail,
              href: exportHref,
            },
          ].map(function (option) {
            return (
              <a
                key={option.label}
                href={option.href}
                title={option.detail}
                className="inline-flex min-h-9 items-center rounded-lg border border-m-border px-2.5 py-1 text-xs font-medium text-white hover:border-m-accent/70"
              >
                {option.label}
              </a>
            );
          })}
        </div>
      </div>
      <p className={`text-sm text-m-text-muted ${data?.note ? "mb-2" : "mb-6"}`}>{data?.subtitle}</p>
      {data?.note ? <p className="text-xs text-m-text-muted mb-6">{data.note}</p> : null}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-m-card rounded-lg p-4 border border-m-border">
          <p className="text-xs text-m-text-muted">{data?.dash === "purchasing" ? "Line count" : "Rows"}</p>
          <p className="text-xl font-bold text-white">
            {data?.dash === "purchasing"
              ? formatPurchasingDrilldownCount(data?.totals?.lineCount, totalRows, data?.feed_loaded)
              : Number(
                  data?.dash === "returns" ? data?.totals?.rows ?? totalRows : totalRows
                ).toLocaleString("en-US")}
          </p>
        </div>
        <div className="bg-m-card rounded-lg p-4 border border-m-border">
          <p className="text-xs text-m-text-muted">
            {data?.dash === "purchasing"
              ? data?.amountLabel || "Total $"
              : data?.amountLabel
                ? humanizeFieldLabel(data.amountLabel)
                : data?.grain === "lines"
                  ? "Line sales"
                  : "Merchandise amount"}
          </p>
          <p className="text-xl font-bold text-white">{formatTotal(data?.amountFormat, data?.totals?.revenue)}</p>
        </div>
        {data?.dash === "purchasing" ? (
          <div className="bg-m-card rounded-lg p-4 border border-m-border">
            <p className="text-xs text-m-text-muted">POs</p>
            <p className="text-xl font-bold text-white">
              {formatPurchasingDrilldownCount(data?.totals?.poCount, 0, data?.feed_loaded)}
            </p>
          </div>
        ) : data?.hideGp ? null : data?.grain !== "lines" ||
          data?.dash === "orders" ||
          data?.dash === "quotes" ||
          data?.dash === "ar-open" ||
          data?.dash === "ar-paid" ||
          data?.dash === "ap-open" ||
          data?.dash === "ap-paid" ||
          data?.dash === "inventory" ? (
          <div className="bg-m-card rounded-lg p-4 border border-m-border">
            <p className="text-xs text-m-text-muted">{data?.gpLabel || "GP $"}</p>
            <p className="text-xl font-bold text-white">{formatTotal(data?.gpFormat, data?.totals?.gp)}</p>
          </div>
        ) : null}
      </div>

      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        {data?.note ? <p className="text-xs text-m-text-muted mb-3">{data.note}</p> : null}
        {data?.truncated ? (
          <p className="text-xs text-m-text-muted mb-3">
            Showing the most recent {totalRows} of {data?.totals?.rows}
          </p>
        ) : null}
        <p className="text-xs text-m-text-muted mb-4">Click a row to drill further when available. Right-click opens a new tab.</p>
        {invoiceResults ? (
          <form
            className="mb-4 flex flex-wrap items-end gap-3"
            onSubmit={function (event) {
              event.preventDefault();
              applySearch(draftQ);
            }}
          >
            <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-sm font-medium text-m-text">
              Search all records
              <input
                value={draftQ}
                onChange={function (event) {
                  setDraftQ(event.target.value);
                }}
                className="ui-input"
                placeholder="Invoice #, customer name, or customer #"
              />
            </label>
            <button type="submit" className="ui-btn-primary">
              Search
            </button>
            {searchQ ? (
              <button
                type="button"
                className="ui-btn"
                onClick={function () {
                  setDraftQ("");
                  applySearch("");
                }}
              >
                Clear
              </button>
            ) : null}
            <p className="w-full text-sm text-m-text">
              {searchQ
                ? "Showing matches for “" + searchQ + "” across all records. Next and Prev stay on this search."
                : "Search runs across all records, not just the rows on this page."}
            </p>
          </form>
        ) : null}
        {!pageRows && searchQ ? (
          <p className="text-sm text-m-text px-1 py-6">
            No records match “{searchQ}” across all records. Page controls stay on this search.
          </p>
        ) : (
        <DataTable
          columns={columns}
          data={data?.rows || []}
          pageSize={Math.max((data?.rows || []).length, 1)}
          totalScope="page"
          showExports={false}
          stickyKeys={stickyKeys}
          scrollLayout={scrollLayout}
          serverSearch={invoiceResults}
          drilldown={data?.grain === "lines" || data?.grain === "cells" ? undefined : rowDrilldown}
        />
        )}
        {(searchQ || totalPages > 1) && (
          <div className="flex justify-between items-center mt-4 px-4">
            <span className="text-sm text-m-text">
              {searchQ ? "Search covers all records. " : ""}
              Page {totalPages === 0 ? 0 : page + 1} of {totalPages.toLocaleString("en-US")}
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => goPage(Math.max(0, page - 1))}
                disabled={page === 0}
                className="px-3 py-1 bg-m-dark border border-m-border rounded text-sm disabled:opacity-50"
              >
                Prev
              </button>
              <button
                onClick={() => goPage(Math.min(totalPages - 1, page + 1))}
                disabled={totalPages === 0 || page >= totalPages - 1}
                className="px-3 py-1 bg-m-dark border border-m-border rounded text-sm disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
