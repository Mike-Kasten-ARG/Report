"use client";

import MikeChart from "../MikeChart";
import { asRows, formatValue, getPath } from "../../lib/reports/format";
import { openAskMike } from "../../lib/askMikeOpen";
import { buildDashboardAskPrompt } from "../../lib/dashboards/normalize";
import type {
  DashboardLayout,
  DashboardWidget,
  ResolvedWidget,
} from "../../lib/dashboards/types";

const COL: Record<number, string> = {
  3: "col-span-12 sm:col-span-6 lg:col-span-3",
  4: "col-span-12 sm:col-span-6 lg:col-span-4",
  6: "col-span-12 lg:col-span-6",
  12: "col-span-12",
};

function hintText(data: unknown, path?: string) {
  if (!path) return undefined;
  const value = getPath(data, path);
  if (value == null || value === "") return undefined;
  const n = Number(value);
  if (Number.isFinite(n) && Math.abs(n) <= 5) {
    const already = Math.abs(n) > 1.5;
    const pct = already ? n : n * 100;
    return (pct > 0 ? "+" : "") + pct.toFixed(1) + "%";
  }
  return String(value);
}

export default function DashboardWidgetCard({
  widget,
  resolved,
  layout,
  dashboardName,
  canAskMike,
  selected,
  onSelect,
}: {
  widget: DashboardWidget;
  resolved?: ResolvedWidget;
  layout: DashboardLayout;
  dashboardName: string;
  canAskMike: boolean;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const data = resolved && resolved.ok ? resolved.data : null;
  const col = COL[widget.w] || COL[6];

  function askAbout() {
    const prompt =
      widget.type === "ask" && widget.askPrompt
        ? widget.askPrompt
        : buildDashboardAskPrompt({ name: dashboardName, layout: layout, widget: widget });
    openAskMike(prompt, { predict: widget.askMode === "Predict" });
  }

  function body() {
    if (widget.type === "text") {
      return <p className="text-sm text-m-text whitespace-pre-wrap">{widget.text || "Empty note — click this card, then type on the right."}</p>;
    }
    if (widget.type === "ask") {
      return (
        <div>
          <p className="text-sm text-m-text-muted whitespace-pre-wrap">
            {widget.askPrompt || "Ask Mike to summarize this dashboard."}
          </p>
          {canAskMike ? (
            <button
              type="button"
              onClick={function (e) {
                e.stopPropagation();
                askAbout();
              }}
              className="mt-3 px-3 py-1.5 rounded bg-m-accent text-m-on-accent text-xs font-medium"
            >
              {widget.askMode === "Predict" ? "Ask Mike · Predict" : "Ask Mike"}
            </button>
          ) : (
            <p className="mt-3 text-[11px] text-m-text-muted">Ask Mike is not available for this user.</p>
          )}
        </div>
      );
    }
    if (resolved && !resolved.ok) {
      return <p className="text-sm text-red-300">{resolved.error || "Could not load these numbers. Try refreshing the page."}</p>;
    }
    if (!resolved) {
      return <p className="text-sm text-m-text-muted">Loading numbers…</p>;
    }
    if (widget.type === "kpi") {
      const kpis = (widget.bind && widget.bind.kpis) || [];
      if (!kpis.length) return <p className="text-sm text-m-text-muted">This KPI card has no numbers yet. Start from a template, or add a different card.</p>;
      return (
        <div className={"grid gap-3 " + (kpis.length > 1 ? "grid-cols-2 xl:grid-cols-3" : "grid-cols-1")}>
          {kpis.map(function (kpi) {
            const value = formatValue(getPath(data, kpi.path), kpi.format);
            const hint = hintText(data, kpi.hintPath);
            return (
              <div key={kpi.path + kpi.label} className="bg-m-dark/60 border border-m-border rounded-lg p-3">
                <p className="text-sm text-m-text-muted mb-1">{kpi.label}</p>
                <p className="text-xl font-bold text-white break-words">{value}</p>
                {hint ? <p className="text-xs text-m-text-muted mt-1">{hint}</p> : null}
              </div>
            );
          })}
        </div>
      );
    }
    if (widget.type === "chart") {
      const chart = widget.bind && widget.bind.chart;
      if (!chart) return <p className="text-sm text-m-text-muted">This chart has no data yet. Start from a template, or add a different card.</p>;
      const rows = asRows(getPath(data, chart.rowsPath)).slice(0, chart.limit || 8);
      return (
        <MikeChart
          chart={{
            type: chart.chartType === "line" ? "line" : "bar",
            title: "",
            xKey: chart.xKey,
            yKey: chart.yKey,
            data: rows,
          }}
        />
      );
    }
    if (widget.type === "table") {
      const table = widget.bind && widget.bind.table;
      if (!table) return <p className="text-sm text-m-text-muted">This table has no data yet. Start from a template, or add a different card.</p>;
      const rows = asRows(getPath(data, table.rowsPath)).slice(0, table.limit || 12);
      if (!rows.length) return <p className="text-sm text-m-text-muted">No rows for this year / month / branch window.</p>;
      return (
        <div className="overflow-x-auto table-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-m-border text-left text-[11px] uppercase tracking-wide text-m-text-muted">
                {table.columns.map(function (col) {
                  return (
                    <th key={col.key} className="px-3 py-2 font-medium">
                      {col.label}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map(function (row, idx) {
                return (
                  <tr key={idx} className="border-b border-m-border/50">
                    {table.columns.map(function (col) {
                      return (
                        <td key={col.key} className="px-3 py-2 text-m-text">
                          {formatValue(row[col.key], col.format)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }
    return null;
  }

  return (
    <section
      className={
        col +
        " bg-m-card border rounded-lg p-4 " +
        (selected ? "border-m-accent" : "border-m-border") +
        (onSelect ? " cursor-pointer" : "")
      }
      onClick={onSelect}
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-white">{widget.title || widget.type}</h3>
          {widget.tool ? <p className="text-[10px] text-m-text-muted mt-0.5">Live numbers</p> : null}
        </div>
        {canAskMike && widget.type !== "ask" ? (
          <button
            type="button"
            onClick={function (e) {
              e.stopPropagation();
              askAbout();
            }}
            className="text-[11px] text-m-accent hover:text-white shrink-0"
          >
            Ask about this
          </button>
        ) : null}
      </div>
      {body()}
    </section>
  );
}
