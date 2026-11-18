"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useDrillMenu } from "./ContextMenu";
import { withRowTenant } from "../lib/combinedChartLabel";
import type { DrilldownQuery } from "../lib/drilldown";
import { displayCell, displayLabel } from "../lib/displayCell";
import { formatCellTimestamp } from "../lib/format/datetime";
import { formatSignedMoney, formatSignedNumber, finiteNumber } from "../lib/formatSigned";
import DataStaleBadge from "./DataStaleBadge";
import {
  deleteSavedView,
  downloadTextFile,
  filterRows,
  normalizePageSize,
  pageSizeOptions,
  readSavedViews,
  resolveFooterValue,
  rowsToCsv,
  sortRows,
  tableFooterLabelSpan,
  tableFooterTotalLabel,
  upsertSavedView,
  type SavedTableView,
  type TableSortDir,
} from "../lib/tableViews";
import { UiEmpty } from "./UiStates";
import {
  stickyColumnOffsets,
  tableColumnFitWidthPx,
  tableColumnRole,
  tableFixedCellClass,
  tableScrollCellClass,
  tableStickyEdgeStyle,
  tableStickyFillClass,
  type TableColumnRole,
} from "../lib/tableLayout";

interface Column {
  key: string;
  label: string;
  format?: (value: any, row?: Record<string, unknown>) => string;
  total?: boolean;
  /** Custom footer for ratios (weighted average, etc.). Takes precedence over summing. */
  footer?: (rows: Record<string, unknown>[]) => unknown;
  className?: string;
  /** Column-level min width; does not change the default role percentages. */
  minWidth?: string;
  uomKey?: string;
  hintKey?: string;
}

interface DataTableProps {
  columns: Column[];
  data: any[];
  pageSize?: number;
  drilldown?: (row: any) => DrilldownQuery | null | undefined;
  viewId?: string;
  toolbar?: boolean;
  savedViews?: boolean;
  filename?: string;
  /** Page rows from a larger drilldown, rather than the full filtered set. */
  totalScope?: "page";
  /** Client-side Export view / Export all. Drilldowns use the page toolbar instead. */
  showExports?: boolean;
  /** Keep these keys visible while the table scrolls horizontally. */
  stickyKeys?: string[];
  /** Min-width columns + horizontal scroll instead of table-fixed squeeze. */
  scrollLayout?: boolean;
  /** The parent already searches the full result set. Hide the in-table page filter. */
  serverSearch?: boolean;
}

function defaultCell(key: string, value: unknown): string {
  if (displayCell(value) === "—") return "—";
  const n = finiteNumber(value);
  if (n != null && (typeof value === "number" || /^-?\d+(\.\d+)?$/.test(String(value).trim()))) {
    if (/amt|amount|sales|gp|ext|value|money|freight|balance|cost|billed|damage|openAmt|shortValue/i.test(key)) {
      return formatSignedMoney(n, { compact: true });
    }
    return formatSignedNumber(n, { digits: Math.abs(n) >= 100 ? 0 : 1 });
  }
  const stamped = formatCellTimestamp(value);
  if (stamped) return stamped;
  return displayCell(value);
}

function cellText(col: Column, row: Record<string, unknown>): string {
  const raw = row[col.key];
  if (col.format) return displayCell(raw, col.format(raw, row));
  return defaultCell(col.key, raw);
}

type ColumnRole = TableColumnRole;

function columnRole(col: Column): ColumnRole {
  return tableColumnRole(col.key, String(col.label || ""));
}

function columnWidth(role: ColumnRole): string {
  if (role === "name") return "24%";
  if (role === "money") return "11%";
  if (role === "date") return "10%";
  return "8%";
}

function columnClass(role: ColumnRole, extra?: string, scrollLayout?: boolean, fit?: boolean): string {
  if (fit && !scrollLayout) {
    const align = role === "money" ? "text-right tabular-nums " : "";
    return "px-2 py-1.5 align-middle " + align + "whitespace-nowrap" + (extra ? " " + extra : "");
  }
  const clip = scrollLayout ? tableScrollCellClass(role) : tableFixedCellClass(role);
  return "px-2 py-1.5 align-middle " + clip + (extra ? " " + extra : "");
}

function colStyle(col: Column): { width: string; minWidth?: string } {
  if (col.minWidth) return { width: col.minWidth, minWidth: col.minWidth };
  return { width: columnWidth(columnRole(col)) };
}

export default function DataTable({
  columns,
  data,
  pageSize = 20,
  drilldown,
  viewId,
  toolbar = true,
  savedViews = true,
  filename,
  totalScope,
  showExports = true,
  stickyKeys,
  scrollLayout = false,
  serverSearch = false,
}: DataTableProps) {
  const tableId = viewId || columns.map(function (col) { return col.key; }).join("-").slice(0, 80) || "table";
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<TableSortDir>("asc");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(function () {
    return normalizePageSize(pageSize);
  });
  const [q, setQ] = useState("");
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [chooserOpen, setChooserOpen] = useState(false);
  const [views, setViews] = useState<SavedTableView[]>([]);
  const [viewName, setViewName] = useState("");
  const [activeView, setActiveView] = useState("");
  const { hrefFor, go } = useDrillMenu();
  const router = useRouter();

  useEffect(
    function () {
      setSize(normalizePageSize(pageSize));
    },
    [pageSize]
  );

  useEffect(
    function () {
      setViews(readSavedViews(tableId));
    },
    [tableId]
  );

  const visibleCols = useMemo(
    function () {
      const shown = columns.filter(function (col) {
        return !hidden[col.key];
      });
      return shown.length ? shown : columns.slice(0, 1);
    },
    [columns, hidden]
  );

  const searchKeys = useMemo(
    function () {
      return visibleCols.map(function (col) {
        return col.key;
      });
    },
    [visibleCols]
  );

  const filtered = useMemo(
    function () {
      return filterRows((data || []) as Record<string, unknown>[], q, searchKeys);
    },
    [data, q, searchKeys]
  );

  const sorted = useMemo(
    function () {
      return sortRows(filtered, sortKey, sortDir);
    },
    [filtered, sortKey, sortDir]
  );

  const totalPages = Math.max(1, Math.ceil(sorted.length / size));
  const safePage = Math.min(page, totalPages - 1);
  const paged = sorted.slice(safePage * size, (safePage + 1) * size);

  function applyView(view: SavedTableView) {
    const nextHidden: Record<string, boolean> = {};
    for (let i = 0; i < view.hiddenKeys.length; i++) nextHidden[view.hiddenKeys[i]] = true;
    setHidden(nextHidden);
    setSortKey(view.sortKey);
    setSortDir(view.sortDir);
    setSize(normalizePageSize(view.pageSize, pageSize));
    setQ(view.q || "");
    setPage(0);
    setActiveView(view.name);
  }

  function currentHiddenKeys() {
    return columns
      .filter(function (col) {
        return hidden[col.key];
      })
      .map(function (col) {
        return col.key;
      });
  }

  function saveView() {
    const name = viewName.trim();
    if (!name) return;
    const next = upsertSavedView(tableId, {
      name: name,
      hiddenKeys: currentHiddenKeys(),
      sortKey: sortKey,
      sortDir: sortDir,
      pageSize: size,
      q: q,
    });
    setViews(next);
    setActiveView(name);
    setViewName("");
  }

  function exportRows(scope: "view" | "all") {
    const cols = scope === "view" ? visibleCols : columns;
    const rows = scope === "view" ? sorted : ((data || []) as Record<string, unknown>[]);
    const stamp = new Date().toISOString().slice(0, 10);
    const base = (filename || tableId || "table").replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 60);
    downloadTextFile(
      base + (scope === "view" ? "-view-" : "-all-") + stamp + ".csv",
      rowsToCsv(rows, cols.map(function (col) {
        return {
          key: col.key,
          label: col.label,
          format: function (value: unknown, row: Record<string, unknown>) {
            return cellText(col, row);
          },
        };
      }))
    );
  }

  if (!data || !data.length) {
    return <UiEmpty>No rows to show.</UiEmpty>;
  }

  const sizes = pageSizeOptions(pageSize);
  const wide = scrollLayout || Boolean(stickyKeys && stickyKeys.length);
  const stick = wide ? stickyKeys || [] : [];
  const minWidths: Record<string, number> = {};
  for (let i = 0; i < visibleCols.length; i++) {
    const col = visibleCols[i];
    const header = displayLabel(col.label, col.key);
    const values: string[] = [];
    if (wide) {
      for (let r = 0; r < filtered.length; r++) {
        const text = cellText(col, filtered[r]);
        const hint = col.hintKey ? String(filtered[r][col.hintKey] || "").trim() : "";
        values.push(hint ? text + " " + hint : text);
      }
    }
    minWidths[col.key] = wide
      ? tableColumnFitWidthPx(col.key, header, values)
      : tableColumnFitWidthPx(col.key, header, []);
  }
  const stickyLeft = stickyColumnOffsets(
    visibleCols.map(function (col) {
      return col.key;
    }),
    stick,
    minWidths
  );
  const lastSticky = stick.length ? stick[stick.length - 1] : "";
  const footerLabelSpan = tableFooterLabelSpan(visibleCols, filtered);
  const footerScopeLabel =
    totalScope === "page"
      ? "Page subtotal · " + filtered.length.toLocaleString("en-US") + " rows"
      : tableFooterTotalLabel(filtered.length, paged.length);

  function cellLayout(col: Column, role: ColumnRole, extra?: string, header?: boolean) {
    const isSticky = stick.indexOf(col.key) >= 0;
    const left = stickyLeft[col.key];
    const z = header ? (isSticky ? "z-30" : "z-20") : isSticky ? "z-10" : "";
    const stickyBg = wide ? "bg-[rgb(var(--m-card))] " : "bg-m-card ";
    const fill = tableStickyFillClass(wide, isSticky, header);
    const edgeStyle = tableStickyEdgeStyle(wide, isSticky && col.key === lastSticky);
    return {
      className:
        (header ? "sticky top-0 " + stickyBg : isSticky ? "sticky " + stickyBg : "") +
        (isSticky ? "left-0 " : "") +
        z +
        " " +
        columnClass(role, extra, wide, !!col.minWidth) +
        (fill ? " " + fill : ""),
      style: wide
        ? {
            minWidth: minWidths[col.key] + "px",
            width: minWidths[col.key] + "px",
            left: isSticky ? (left || 0) + "px" : undefined,
            boxShadow: edgeStyle.boxShadow,
          }
        : col.minWidth
          ? { width: col.minWidth, minWidth: col.minWidth }
          : undefined,
    };
  }

  return (
    <div>
      {toolbar ? (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {serverSearch ? null : (
            <>
          <label className="sr-only" htmlFor={"dt-search-" + tableId}>
            Search this page
          </label>
          <input
            id={"dt-search-" + tableId}
            value={q}
            onChange={function (e) {
              setQ(e.target.value);
              setPage(0);
              setActiveView("");
            }}
            placeholder="Search this page"
            className="ui-input min-h-9 py-1.5 text-sm w-44 sm:w-56"
          />
            </>
          )}
          <label className="text-[11px] text-m-text-muted flex items-center gap-1">
            Rows
            <select
              value={size}
              onChange={function (e) {
                setSize(normalizePageSize(e.target.value, pageSize));
                setPage(0);
              }}
              className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-xs text-white"
            >
              {sizes.map(function (n) {
                return (
                  <option key={n} value={n}>
                    {n}
                  </option>
                );
              })}
            </select>
          </label>
          <div className="relative">
            <button
              type="button"
              className="ui-btn text-xs min-h-9 py-1.5"
              onClick={function () {
                setChooserOpen(!chooserOpen);
              }}
            >
              Columns
            </button>
            {chooserOpen ? (
              <div className="absolute z-30 mt-1 w-52 rounded-lg border border-m-border bg-m-card p-2 shadow-xl">
                {columns.map(function (col) {
                  return (
                    <label key={col.key} className="flex items-center gap-2 px-1 py-1 text-xs text-m-text">
                      <input
                        type="checkbox"
                        checked={!hidden[col.key]}
                        onChange={function () {
                          const next = Object.assign({}, hidden);
                          if (next[col.key]) delete next[col.key];
                          else next[col.key] = true;
                          const still = columns.some(function (c) {
                            return !next[c.key];
                          });
                          if (!still) return;
                          setHidden(next);
                        }}
                      />
                      {displayLabel(col.label, col.key)}
                    </label>
                  );
                })}
              </div>
            ) : null}
          </div>
          {showExports ? (
            <>
              <button type="button" className="ui-btn text-xs min-h-9 py-1.5" onClick={function () { exportRows("view"); }}>
                Export view
              </button>
              <button type="button" className="ui-btn text-xs min-h-9 py-1.5" onClick={function () { exportRows("all"); }}>
                Export all
              </button>
            </>
          ) : null}
          <DataStaleBadge />
          {savedViews ? (
            <div className="flex items-center gap-1 ml-auto">
              <select
                value={activeView}
                onChange={function (e) {
                  const name = e.target.value;
                  if (!name) {
                    setActiveView("");
                    return;
                  }
                  const hit = views.filter(function (v) { return v.name === name; })[0];
                  if (hit) applyView(hit);
                }}
                className="bg-m-dark border border-m-border rounded px-2 py-1.5 text-xs text-m-text max-w-[9rem]"
                aria-label="Saved views"
              >
                <option value="">Saved views</option>
                {views.map(function (view) {
                  return (
                    <option key={view.name} value={view.name}>
                      {view.name}
                    </option>
                  );
                })}
              </select>
              <input
                value={viewName}
                onChange={function (e) {
                  setViewName(e.target.value);
                }}
                placeholder="Name view"
                className="ui-input min-h-9 py-1.5 text-xs w-28"
              />
              <button type="button" className="ui-btn text-xs min-h-9 py-1.5" onClick={saveView} disabled={!viewName.trim()}>
                Save view
              </button>
              {activeView ? (
                <button
                  type="button"
                  className="text-[11px] text-m-text-muted hover:text-red-300"
                  onClick={function () {
                    setViews(deleteSavedView(tableId, activeView));
                    setActiveView("");
                  }}
                >
                  Forget
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-auto table-scroll max-h-[32rem]">
        <table className={wide ? "w-max min-w-full text-sm whitespace-nowrap table-wide" : "w-full table-fixed text-sm"}>
          <colgroup>
            {visibleCols.map(function (col) {
              return (
                <col
                  key={col.key}
                  style={
                    wide
                      ? { minWidth: minWidths[col.key] + "px", width: minWidths[col.key] + "px" }
                      : colStyle(col)
                  }
                />
              );
            })}
          </colgroup>
          <thead>
            <tr className="border-b border-m-border">
              {visibleCols.map(function (col) {
                const role = columnRole(col);
                const layout = cellLayout(col, role, "text-m-text-muted font-medium cursor-pointer hover:text-m-text", true);
                return (
                  <th
                    key={col.key}
                    onClick={function () {
                      setSortKey(col.key);
                      setSortDir(sortKey === col.key && sortDir === "asc" ? "desc" : "asc");
                    }}
                    className={layout.className}
                    style={layout.style}
                    title={displayLabel(col.label, col.key)}
                  >
                    {displayLabel(col.label, col.key)} {sortKey === col.key ? (sortDir === "asc" ? "↑" : "↓") : ""}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {paged.map(function (row, i) {
              const raw = drilldown ? drilldown(row) : null;
              const query = raw ? withRowTenant(raw, row) : null;
              const href = query ? hrefFor(query) : "";
              return (
                <tr
                  key={i}
                  className={`border-b border-m-border/50 hover:bg-white/[0.03] ${query ? "cursor-pointer" : ""}`}
                  title={query ? "Tap for raw data" : undefined}
                  onClick={
                    query
                      ? function () {
                          router.push(href);
                        }
                      : undefined
                  }
                  onContextMenu={
                    query
                      ? function (e) {
                          e.preventDefault();
                          e.stopPropagation();
                          go(query, true);
                        }
                      : undefined
                  }
                >
                  {visibleCols.map(function (col) {
                    const role = columnRole(col);
                    const text = cellText(col, row);
                    const hint = col.hintKey ? String(row[col.hintKey] || "").trim() : "";
                    const layout = cellLayout(col, role, "text-m-text/90" + (col.className ? " " + col.className : ""));
                    return (
                      <td key={col.key} className={layout.className} style={layout.style} title={role === "name" || wide ? text : undefined}>
                        {text}
                        {hint ? <span className="ml-1 text-[10px] font-normal text-m-text-muted">{hint}</span> : null}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          {filtered.length ? (
            <tfoot>
              <tr className="border-t border-m-border bg-m-dark/40">
                {visibleCols.map(function (col, idx) {
                  if (idx > 0 && idx < footerLabelSpan) return null;
                  const sum = resolveFooterValue(col, filtered);
                  const role = columnRole(col);
                  const layout = cellLayout(col, role, "text-xs text-m-text-muted font-medium");
                  const footerRow = Object.assign({}, filtered[0] || {}, { [col.key]: sum, pricingUom: "", stockUom: "", costBasis: "" });
                  const isScopeLabel = idx === 0 && sum == null;
                  return (
                    <td
                      key={col.key}
                      colSpan={isScopeLabel ? footerLabelSpan : undefined}
                      className={
                        isScopeLabel
                          ? "px-2 py-1.5 align-middle text-xs text-m-text-muted font-medium whitespace-normal"
                          : layout.className
                      }
                      style={isScopeLabel ? undefined : layout.style}
                      title={isScopeLabel ? footerScopeLabel : undefined}
                    >
                      {isScopeLabel ? footerScopeLabel : sum == null ? "" : cellText(col, footerRow)}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {sorted.length === 0 ? (
        <p className="text-sm text-m-text mt-3">
          {q ? "No rows on this page match “" + q + "”." : "No rows to show."}
        </p>
      ) : (
        <div className="flex justify-between items-center mt-4 px-1 sm:px-4 gap-3">
          <span className="text-sm text-m-text-muted">
            {filtered.length === data.length
              ? data.length.toLocaleString("en-US") + " rows"
              : filtered.length.toLocaleString("en-US") + " of " + data.length.toLocaleString("en-US") + " rows"}
            {totalPages > 1 ? " · Page " + (safePage + 1) + " of " + totalPages : ""}
          </span>
          {totalPages > 1 ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={function () {
                  setPage(Math.max(0, safePage - 1));
                }}
                disabled={safePage === 0}
                className="ui-btn disabled:opacity-50"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={function () {
                  setPage(Math.min(totalPages - 1, safePage + 1));
                }}
                disabled={safePage >= totalPages - 1}
                className="ui-btn disabled:opacity-50"
              >
                Next
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
