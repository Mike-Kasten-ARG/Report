"use client";

import { useState } from "react";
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
  const { onContextMenu, menuNode } = useDrillMenu();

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
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-m-border">
              {columns.map((col) => (
                <th
                  key={col.key}
                  onClick={() => { setSortKey(col.key); setSortDir(sortKey === col.key && sortDir === "asc" ? "desc" : "asc"); }}
                  className="px-4 py-3 text-left text-m-text-muted font-medium cursor-pointer hover:text-white"
                >
                  {col.label} {sortKey === col.key ? (sortDir === "asc" ? "↑" : "↓") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.map((row, i) => (
              <tr
                key={i}
                className={`border-b border-m-border/50 hover:bg-m-card/50 ${drilldown ? "cursor-context-menu" : ""}`}
                title={drilldown ? "Right-click to view raw data" : undefined}
                onContextMenu={
                  drilldown
                    ? (e) => {
                        const query = drilldown(row);
                        if (query) onContextMenu(e, query);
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
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex justify-between items-center mt-4 px-4">
          <span className="text-sm text-m-text-muted">Page {page + 1} of {totalPages}</span>
          <div className="flex gap-2">
            <button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0} className="px-3 py-1 bg-m-card rounded text-sm disabled:opacity-50">Prev</button>
            <button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1} className="px-3 py-1 bg-m-card rounded text-sm disabled:opacity-50">Next</button>
          </div>
        </div>
      )}
      {menuNode}
    </div>
  );
}
