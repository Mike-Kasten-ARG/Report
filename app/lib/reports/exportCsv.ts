import { displayLabel } from "../displayCell";
import { csvEscape } from "../export/tableExport";
import { asOfLabel, asRows, formatValue, getPath, todayStamp } from "./format";
import { formatScorecardMetricEntry } from "./metricUnits";
import type { ReportBlock, ReportDoc, ReportFilters, ResolvedMap } from "./types";

function resolvedData(block: ReportBlock, resolved: ResolvedMap) {
  const hit = resolved[block.id];
  if (!hit) return { ok: true, data: null as unknown, error: "" };
  return { ok: hit.ok, data: hit.data, error: hit.error || "" };
}

function pushBlank(lines: string[]) {
  if (lines.length && lines[lines.length - 1] !== "") lines.push("");
}

function sectionTitle(block: ReportBlock, fallback: string) {
  return String(block.title || fallback).trim() || fallback;
}

function appendSection(lines: string[], title: string, columns: string[], rows: string[][]) {
  pushBlank(lines);
  lines.push(csvEscape("# " + title));
  if (!columns.length) {
    lines.push(csvEscape("(no columns)"));
    return;
  }
  lines.push(columns.map(csvEscape).join(","));
  if (!rows.length) {
    lines.push(csvEscape("(no rows)"));
    return;
  }
  for (let i = 0; i < rows.length; i++) {
    lines.push(rows[i].map(csvEscape).join(","));
  }
}

function blockToCsv(block: ReportBlock, resolved: ResolvedMap, lines: string[]) {
  const { data, ok, error } = resolvedData(block, resolved);
  if (block.type === "kpi") {
    const kpis = (block.bind && block.bind.kpis) || [];
    const rows: string[][] = [];
    for (let i = 0; i < kpis.length; i++) {
      rows.push([
        kpis[i].label,
        ok ? formatValue(getPath(data, kpis[i].path), kpis[i].format) : error || "n/a",
      ]);
    }
    appendSection(lines, sectionTitle(block, "KPIs"), ["Metric", "Value"], rows);
    return;
  }
  if (block.type === "table") {
    const spec = block.bind && block.bind.table;
    if (!spec) return;
    const raw = ok ? asRows(getPath(data, spec.rowsPath)) : [];
    const cols = spec.columns;
    const rows: string[][] = [];
    for (let i = 0; i < raw.length; i++) {
      const row: string[] = [];
      for (let c = 0; c < cols.length; c++) {
        row.push(formatValue(raw[i][cols[c].key], cols[c].format));
      }
      rows.push(row);
    }
    appendSection(
      lines,
      sectionTitle(block, "Table"),
      cols.map(function (col) {
        return displayLabel(col.label, col.key);
      }),
      rows
    );
    return;
  }
  if (block.type === "chart") {
    const spec = block.bind && block.bind.chart;
    if (!spec) return;
    const raw = ok ? asRows(getPath(data, spec.rowsPath)) : [];
    const rows: string[][] = [];
    for (let i = 0; i < raw.length; i++) {
      rows.push([
        String(raw[i][spec.xKey] == null ? "" : raw[i][spec.xKey]),
        String(raw[i][spec.yKey] == null ? "" : raw[i][spec.yKey]),
      ]);
    }
    appendSection(lines, sectionTitle(block, "Chart"), [spec.xKey || "label", spec.yKey || "value"], rows);
    return;
  }
  if (block.type === "scorecard") {
    const spec = block.bind && block.bind.scorecard;
    if (!spec) return;
    const rows: string[][] = [
      ["Grade", ok ? String(getPath(data, spec.gradePath) || "—") : error || "n/a"],
    ];
    if (spec.scorePath) {
      rows.push(["Score", ok ? String(getPath(data, spec.scorePath) ?? "") : ""]);
    }
    if (spec.labelPath) {
      rows.push(["Label", ok ? String(getPath(data, spec.labelPath) || "") : ""]);
    }
    const metrics = ok && spec.metricsPath ? getPath(data, spec.metricsPath) : null;
    if (metrics && typeof metrics === "object") {
      const obj = metrics as Record<string, any>;
      const keys = Object.keys(obj);
      for (let i = 0; i < keys.length; i++) {
        const row = obj[keys[i]];
        if (!row || typeof row !== "object") continue;
        const entry = formatScorecardMetricEntry(row, keys[i]);
        rows.push([
          entry ? entry.label : String(row.name || row.short || keys[i]),
          entry ? entry.value : String(row.current == null ? "" : row.current),
        ]);
      }
    }
    appendSection(lines, sectionTitle(block, "Scorecard"), ["Field", "Value"], rows);
    return;
  }
  if (block.type === "narrative" || block.type === "text") {
    const path = (block.bind && block.bind.narrativePath) || "";
    const text = block.type === "text"
      ? String((block.bind && block.bind.text) || "")
      : ok
        ? String(getPath(data, path) || (block.bind && block.bind.text) || "")
        : error || "";
    if (!text.trim()) return;
    appendSection(lines, sectionTitle(block, block.type === "text" ? "Notes" : "Ask Mike"), ["Text"], [[text]]);
  }
}

export function buildReportCsv(doc: ReportDoc, resolved: ResolvedMap, filters: ReportFilters) {
  const lines: string[] = [];
  lines.push(csvEscape("Mike's Builder"));
  lines.push(["As of", asOfLabel(filters), "exported", todayStamp()].map(csvEscape).join(","));
  lines.push(
    ["Filters", "year=" + filters.year, "month=" + filters.month, "salesman=" + filters.salesman, "branch=" + filters.branch]
      .map(csvEscape)
      .join(",")
  );
  for (let p = 0; p < doc.pages.length; p++) {
    const page = doc.pages[p];
    pushBlank(lines);
    lines.push(csvEscape("## Page " + (p + 1)));
    for (let i = 0; i < page.blocks.length; i++) {
      blockToCsv(page.blocks[i], resolved, lines);
    }
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
