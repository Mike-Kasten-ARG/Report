import { displayCell } from "../displayCell";
import { formatCellTimestamp } from "../format/datetime";
import { formatDate, formatMonth } from "../format/display";
import { formatLevelPct, formatSignedInt, formatSignedMoney, formatSignedNumber, formatSignedPct } from "../formatSigned";
import { nyCalendarIso, nyCalendarParts } from "../years";
import type { ValueFormat } from "./types";

export function money(value: unknown) {
  if (value == null || value === "") return "Unavailable";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return formatSignedMoney(n, { compact: true, digits: 0 });
}

export function pct(value: unknown, alreadyPercent = false) {
  return formatLevelPct(value, alreadyPercent);
}

export function num(value: unknown) {
  return formatSignedNumber(value, { digits: 1 });
}

export function int(value: unknown) {
  return formatSignedInt(value);
}

export type FormatValueHint = { path?: string; label?: string; key?: string };

/** User widgets often bind format "pct" to a growth/delta path or label. */
export function isPctDeltaField(hint?: FormatValueHint | string): boolean {
  const text =
    typeof hint === "string"
      ? hint
      : [hint && hint.path, hint && hint.label, hint && hint.key].filter(Boolean).join(" ");
  return /(^|[^a-z])(growth|yoy|mom|delta|change|vsly|vslytd|vslmtd)([^a-z]|$)/i.test(text);
}

export function formatValue(value: unknown, format?: ValueFormat, hint?: FormatValueHint) {
  if (format === "money") return money(value);
  if (format === "pct") {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    const already = Math.abs(n) > 1.5;
    if (isPctDeltaField(hint)) return formatSignedPct(n, already);
    return pct(n, already);
  }
  if (format === "int") return int(value);
  if (format === "number") return num(value);
  const stamped = formatCellTimestamp(value);
  if (stamped) return stamped;
  return displayCell(value);
}

export function getPath(obj: unknown, path: string): unknown {
  if (!path) return obj;
  const parts = path.split(".");
  let cur: unknown = obj;
  for (let i = 0; i < parts.length; i++) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[parts[i]];
  }
  return cur;
}

export function asRows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < value.length; i++) {
    const row = value[i];
    if (row && typeof row === "object" && !Array.isArray(row)) {
      out.push(row as Record<string, unknown>);
    }
  }
  return out;
}

const SCORE_METRIC_LABELS: Record<string, string> = {
  sales: "Sales $",
  gp: "GP $",
  gpPct: "GP%",
  customers: "Customers",
  avgInvoice: "Avg invoice",
  growth: "Growth",
  invoices: "Invoices",
  fill: "Fill rate",
  returns: "Returns",
  onTime: "On-time pay",
  conversion: "Quote conversion",
};

/** Business name for a scorecard metric. Raw ids such as gpPct stay off the report. */
export function scoreMetricLabel(id: string, row?: { name?: unknown; short?: unknown }) {
  const short = row && row.short != null ? String(row.short).trim() : "";
  const name = row && row.name != null ? String(row.name).trim() : "";
  if (short && short !== id) return short;
  if (name && name !== id) return name;
  return SCORE_METRIC_LABELS[id] || id;
}

const SCORECARD_MONEY_IDS: Record<string, true> = { sales: true, gp: true, avgInvoice: true };
const SCORECARD_COUNT_IDS: Record<string, true> = { customers: true, invoices: true };

/** Sales-scorecard line for the executive report. GP% change is percentage points. */
export function formatScorecardMetric(id: string, current: unknown, yoyPct: unknown) {
  const currentText = formatScorecardCurrent(id, current);
  const yoyText = formatScorecardYoy(id, yoyPct);
  return yoyText ? currentText + "  " + yoyText : currentText;
}

function formatScorecardCurrent(id: string, current: unknown) {
  const n = Number(current);
  if (!Number.isFinite(n)) return "—";
  if (id === "gpPct") return n.toFixed(1) + "%";
  if (SCORECARD_COUNT_IDS[id]) return Math.round(n).toLocaleString("en-US");
  if (SCORECARD_MONEY_IDS[id]) return formatValue(n, "money");
  return formatValue(n, "number");
}

const COMPARE_WINDOW =
  /^(LYTD|LMTD|LY|PY|YTD|MTD|YoY|YOY|MoM|budget|prior period|last year|vs budget|vs prior year)$/i;

/** Score caption: "Score 72.4 · versus LYTD". Entity names stay "Score 72.4 · Ada Cole". */
export function formatScoreCompareCaption(score: unknown, label: unknown): string {
  const n = Number(score);
  const hasScore = score != null && score !== "" && Number.isFinite(n);
  const compare = String(label == null ? "" : label).trim();
  if (hasScore && compare && COMPARE_WINDOW.test(compare)) {
    return "Score " + n.toFixed(1) + " · versus " + compare;
  }
  if (hasScore) {
    return "Score " + n.toFixed(1) + (compare ? " · " + compare : " · Sales scorecard");
  }
  return compare || "Sales scorecard";
}

function formatScorecardYoy(id: string, yoyPct: unknown) {
  if (yoyPct == null || yoyPct === "") return "";
  const n = Number(yoyPct);
  if (!Number.isFinite(n)) return "";
  const sign = n > 0 ? "+" : "";
  if (id === "gpPct") return sign + n.toFixed(1) + " pts";
  return sign + n.toFixed(1) + "%";
}

export function asOfLabel(filters: { year: string; month: string }, now = new Date()) {
  const parts = nyCalendarParts(now);
  const year = filters.year && filters.year !== "all" ? filters.year : String(parts.year);
  const month = filters.month && filters.month !== "all" ? filters.month : String(parts.month);
  return formatMonth({ year: Number(year), month: Number(month) });
}

export function todayStamp(now = new Date()) {
  return nyCalendarIso(now);
}

/** User-facing print / mail date. Filenames and CSV keep todayStamp() ISO. */
export function todayLabel(now = new Date()) {
  return formatDate(todayStamp(now));
}
