"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDrillMenu } from "./ContextMenu";
import type { DrilldownQuery } from "../lib/drilldown";

interface Column {
  key: string;
  label: string;
  format?: (value: any) => string;
}

interface DataTableProps {
  columns: Column[];
  data: any[];
  pageSize?: number;
  drilldown?: (row: any) => DrilldownQuery | null | undefined;
}

export default function DataTable({ columns, data, pageSize = 20, drilldown }: DataTableProps) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(0);
  const { hrefFor, go } = useDrillMenu();
  const router = useRouter();

  const sorted = [...data].sort((a, b) => {
    if (!sortKey) return 0;
    const va = a[sortKey], vb = b[sortKey];
    if (typeof va === "number" && typeof vb === "number") return sortDir === "asc" ? va - vb : vb - va;
    return sortDir === "asc" ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
  });

  const paged = sorted.slice(page * pageSize, (page + 1) * pageSize);
  const totalPages = Math.ceil(data.length / pageSize);

  return (
    <div>
      <div className="overflow-x-auto table-scroll">
        <table className="w-full text-sm min-w-[36rem]">
          <thead>
            <tr className="border-b border-m-border">
              {columns.map((col) => (
                <th
                  key={col.key}
                  onClick={() => { setSortKey(col.key); setSortDir(sortKey === col.key && sortDir === "asc" ? "desc" : "asc"); }}
                  className="px-4 py-3 text-left text-m-text-muted font-medium cursor-pointer hover:text-white whitespace-nowrap"
                >
                  {col.label} {sortKey === col.key ? (sortDir === "asc" ? "↑" : "↓") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.map((row, i) => {
              const query = drilldown ? drilldown(row) : null;
              const href = query ? hrefFor(query) : "";
              return (
                <tr
                  key={i}
                  className={`border-b border-m-border/50 hover:bg-m-card/50 ${query ? "cursor-pointer" : ""}`}
                  title={query ? "Tap for raw data" : undefined}
                  onClick={
                    query
                      ? () => {
                          router.push(href);
                        }
                      : undefined
                  }
                  onContextMenu={
                    query
                      ? (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          go(query, true);
                        }
                      : undefined
                  }
                >
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3">
                      {col.format ? col.format(row[col.key]) : row[col.key]}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex justify-between items-center mt-4 px-1 sm:px-4 gap-3">
          <span className="text-sm text-m-text-muted">Page {page + 1} of {totalPages}</span>
          <div className="flex gap-2">
            <button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0} className="min-h-11 px-3 py-2 bg-m-card rounded text-sm disabled:opacity-50">Prev</button>
            <button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1} className="min-h-11 px-3 py-2 bg-m-card rounded text-sm disabled:opacity-50">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
