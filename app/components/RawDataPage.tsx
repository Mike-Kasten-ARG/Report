"use client";
// @ts-nocheck

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import DataTable from "./DataTable";
import { EXPORT_ROW_MAX, formatDate, formatDrilldownTotal, formatMoney, type DrilldownQuery } from "../lib/drilldown";
import { querySuffix } from "../lib/auth/tenantFilter";
import { useSelectedTenantId } from "../lib/useTenantScope";
import { humanizeFieldLabel } from "../lib/format/labels";

function formatCell(format: string | undefined, value: any) {
  if (format === "money") return formatMoney(Number(value));
  if (format === "date") return formatDate(value);
  if (format === "number") return value == null || value === "" ? "" : Number(value).toLocaleString("en-US");
  return value == null ? "" : String(value);
}

function formatTotal(format: string | undefined, value: any) {
  return formatDrilldownTotal(format, value);
}

function safeBack(from: string, defaultBack: string) {
  if (
    from.startsWith("/invoice-dash") ||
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
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const exportHref = `/api/drilldown/export${qs ? `?${qs}` : ""}`;
  const capped = totalRows > EXPORT_ROW_MAX;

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
        format: (v: any) => formatCell(col.format, v),
        total: col.total,
      })),
    [data]
  );

  const rowDrilldown = (row: any): DrilldownQuery | null => {
    const grain = data?.grain;
    const dash = data?.dash || "invoice";
    if (dash === "inventory" && grain !== "cells" && row.prod) {
      return { dash: "inventory", metric: "cells", product: String(row.prod) };
    }
    if (dash === "orders" && grain === "headers" && row.orderNum) {
      return { dash: "orders", metric: "lines", order: String(row.orderNum) };
    }
    if (dash === "quotes" && grain === "headers" && row.quoteNum) {
      return { dash: "quotes", metric: "lines", order: String(row.quoteNum) };
    }
    if (grain === "customers" && row.custNum) {
      return { metric: "invoices", cust: row.custNum };
    }
    if (grain === "invoices" && row.invoiceNum) {
      return { metric: "lines", invoice: String(row.invoiceNum) };
    }
    return null;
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
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );

  return (
    <div>
      <Link href={backHref} className="text-sm text-m-text-muted hover:text-white">
        ← Back
      </Link>
      <h1 className="text-2xl font-bold text-white mt-3 mb-1">{data?.title || "Raw Data"}</h1>
      <p className={`text-sm text-m-text-muted ${data?.note ? "mb-2" : "mb-6"}`}>{data?.subtitle}</p>
      {data?.note ? <p className="text-xs text-m-text-muted mb-6">{data.note}</p> : null}

      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-6">
        <h2 className="text-sm font-semibold text-white mb-1">Export</h2>
        <p className="text-xs text-m-text-muted mb-3">
          Download every row matching these filters
          {capped ? `, capped at ${EXPORT_ROW_MAX.toLocaleString("en-US")} rows` : ", not just this page"}.
          Large downloads can take a minute.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={exportHref + (exportHref.indexOf("?") >= 0 ? "&" : "?") + "format=csv"}
            className="inline-flex items-center px-3 py-2 bg-m-accent text-m-on-accent rounded text-sm hover:opacity-90"
          >
            Export CSV
          </a>
          <a
            href={exportHref}
            className="inline-flex items-center px-3 py-2 rounded border border-m-border text-sm text-white hover:border-m-accent"
          >
            Export Excel
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-m-card rounded-lg p-4 border border-m-border">
          <p className="text-xs text-m-text-muted">{data?.dash === "purchasing" ? "Line count" : "Rows"}</p>
          <p className="text-xl font-bold text-white">
            {Number(
              data?.dash === "purchasing"
                ? data?.totals?.lineCount ?? totalRows
                : data?.dash === "returns"
                  ? data?.totals?.rows ?? totalRows
                  : totalRows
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
                  ? "Line Amount / Sales"
                  : "Merchandise Amount"}
          </p>
          <p className="text-xl font-bold text-white">{formatTotal(data?.amountFormat, data?.totals?.revenue)}</p>
        </div>
        {data?.dash === "purchasing" ? (
          <div className="bg-m-card rounded-lg p-4 border border-m-border">
            <p className="text-xs text-m-text-muted">POs</p>
            <p className="text-xl font-bold text-white">
              {Number(data?.totals?.poCount || 0).toLocaleString("en-US")}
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
        <DataTable
          columns={columns}
          data={data?.rows || []}
          pageSize={Math.max((data?.rows || []).length, 1)}
          drilldown={data?.grain === "lines" || data?.grain === "cells" ? undefined : rowDrilldown}
        />
        {totalPages > 1 && (
          <div className="flex justify-between items-center mt-4 px-4">
            <span className="text-sm text-m-text-muted">
              Page {page + 1} of {totalPages.toLocaleString("en-US")}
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
                disabled={page >= totalPages - 1}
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
