"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import DataTable from "../../components/DataTable";
import { formatDate, formatMoney, type DrilldownQuery } from "../../lib/drilldown";

function formatCell(format: string | undefined, value: any) {
  if (format === "money") return formatMoney(Number(value));
  if (format === "date") return formatDate(value);
  if (format === "number") return Number(value).toLocaleString("en-US");
  return value == null ? "" : String(value);
}

export default function DrilldownPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const qs = searchParams.toString();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/drilldown${qs ? `?${qs}` : ""}`)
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
  }, [qs]);

  const rawFrom = searchParams.get("from") || "/invoice-dash/overview";
  const backHref = rawFrom.startsWith("/invoice-dash") ? rawFrom : "/invoice-dash/overview";
  const page = parseInt(searchParams.get("page") || "0", 10) || 0;
  const pageSize = data?.pageSize || 50;
  const totalRows = data?.totalRows || 0;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));

  const goPage = (next: number) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next <= 0) params.delete("page");
    else params.set("page", String(next));
    router.replace(`/invoice-dash/drilldown?${params.toString()}`);
  };

  const columns = useMemo(
    () =>
      (data?.columns || []).map((col: any) => ({
        key: col.key,
        label: col.label,
        format: (v: any) => formatCell(col.format, v),
      })),
    [data]
  );

  const rowDrilldown = (row: any): DrilldownQuery | null => {
    const grain = data?.grain;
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
      <p className="text-sm text-m-text-muted mb-6">{data?.subtitle}</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-m-card rounded-lg p-4 border border-m-border">
          <p className="text-xs text-m-text-muted">Rows</p>
          <p className="text-xl font-bold text-white">{Number(totalRows).toLocaleString("en-US")}</p>
        </div>
        <div className="bg-m-card rounded-lg p-4 border border-m-border">
          <p className="text-xs text-m-text-muted">{data?.grain === "lines" ? "LINE.EXT" : "MDSE.AMT"}</p>
          <p className="text-xl font-bold text-white">{formatMoney(data?.totals?.revenue)}</p>
        </div>
        {data?.grain !== "lines" && (
          <div className="bg-m-card rounded-lg p-4 border border-m-border">
            <p className="text-xs text-m-text-muted">GP $</p>
            <p className="text-xl font-bold text-white">{formatMoney(data?.totals?.gp)}</p>
          </div>
        )}
      </div>

      <div className="bg-m-card rounded-lg p-5 border border-m-border">
        <p className="text-xs text-m-text-muted mb-4">Click a row to drill further when available. Right-click opens a new tab.</p>
        <DataTable
          columns={columns}
          data={data?.rows || []}
          pageSize={Math.max((data?.rows || []).length, 1)}
          drilldown={data?.grain === "lines" ? undefined : rowDrilldown}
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
