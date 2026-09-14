"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterMultiSelect, FilterSelect } from "../../components/OpenOrderControls";
import { fmtAcct, fmtPct } from "../../lib/glFormat";
import { useGlQuery } from "../../lib/useGlQuery";

export default function GlRawPage() {
  const query = useGlQuery();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  const setGroups = useCallback(
    (values: string[]) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!values.length) params.delete("group");
      else params.set("group", values.join(","));
      const qs = params.toString();
      router.replace(qs ? pathname + "?" + qs : pathname);
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/gl/raw" + query.suffix)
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
        <h1 className="text-2xl font-bold text-white mb-6">GL Raw Data</h1>
        <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-4">
          <p className="text-red-400 font-medium">API Error</p>
          <p className="text-red-300 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const months = data?.months || [];
  const rows = data?.rows || [];
  const exportHref = "/api/gl/raw" + (query.suffix ? query.suffix + "&format=xlsx" : "?format=xlsx");

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-2">
        <h1 className="text-2xl font-bold text-white">GL Raw Data</h1>
        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect
            title="Report"
            value={query.report}
            options={["Income Statement", "Balance Sheet"]}
            allLabel="Income statement & balance sheet"
            onChange={(v) => setParam("report", v)}
          />
          <FilterMultiSelect
            title="GROUP"
            values={query.groups}
            options={data?.groups || []}
            allLabel="All groups"
            onChange={setGroups}
          />
          <FilterSelect
            title="Item"
            value={query.item}
            options={data?.items || []}
            allLabel="All GL accounts"
            onChange={(v) => setParam("item", v)}
          />
        </div>
      </div>
      <p className="text-sm text-m-text-muted mb-4">
        24 month-to-month rolling view. Income statement uses period activity (change in YTD). Balance sheet uses ending balances.
      </p>

      <div className="bg-m-card rounded-lg p-5 border border-m-border mb-6">
        <h2 className="text-sm font-semibold text-white mb-1">Export to Excel</h2>
        <p className="text-xs text-m-text-muted mb-3">Download the 24-month matrix with Total, Previous, MoM, and MoM % for every group.</p>
        <a href={exportHref} className="inline-flex items-center px-3 py-2 bg-m-accent text-white rounded text-sm hover:opacity-90">
          Download Excel
        </a>
      </div>

      <div className="bg-m-card rounded-lg border border-m-border overflow-auto max-h-[78vh]">
        <table className="text-xs whitespace-nowrap">
          <thead className="sticky top-0 z-20">
            <tr className="bg-[#1a1024]">
              <th rowSpan={2} className="sticky left-0 z-30 bg-[#1a1024] px-3 py-2 text-left text-m-text-muted border-b border-r border-m-border min-w-[140px]">
                GROUP
              </th>
              {months.map((m: any) => (
                <th key={m.key} colSpan={4} className="px-2 py-2 text-center text-white border-b border-l border-m-border">
                  {m.label}
                </th>
              ))}
            </tr>
            <tr className="bg-[#1a1024]">
              {months.map((m: any) => (
                <Fragment key={m.key}>
                  <th className="px-2 py-1 text-right text-m-text-muted border-b border-l border-m-border font-medium">Total</th>
                  <th className="px-2 py-1 text-right text-m-text-muted border-b border-l border-m-border font-medium">Previous</th>
                  <th className="px-2 py-1 text-right text-m-text-muted border-b border-l border-m-border font-medium">MoM</th>
                  <th className="px-2 py-1 text-right text-m-text-muted border-b border-l border-m-border font-medium">MoM %</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row: any) => (
              <tr key={row.group} className="hover:bg-m-dark/80">
                <td className="sticky left-0 z-10 bg-m-card px-3 py-1.5 text-white border-b border-r border-m-border/60 font-medium">
                  {row.group}
                </td>
                {(row.cells || []).map((cell: any) => (
                  <Fragment key={cell.key}>
                    <td className="px-2 py-1.5 text-right border-b border-l border-m-border/40 text-m-text">
                      {fmtAcct(cell.value)}
                    </td>
                    <td className="px-2 py-1.5 text-right border-b border-l border-m-border/40 text-m-text-muted">
                      {fmtAcct(cell.previous)}
                    </td>
                    <td className="px-2 py-1.5 text-right border-b border-l border-m-border/40 text-m-text">
                      {fmtAcct(cell.mom)}
                    </td>
                    <td className="px-2 py-1.5 text-right border-b border-l border-m-border/40 text-m-text-muted">
                      {fmtPct(cell.momPct)}
                    </td>
                  </Fragment>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? <p className="p-4 text-sm text-m-text-muted">No GL rows for this filter.</p> : null}
      </div>
    </div>
  );
}
