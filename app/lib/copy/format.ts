/**
 * Ask Mike BI product-writing helpers (home + chrome).
 * Dates / as-of labels delegate to app/lib/format/display.ts (#262) — do not fork.
 * Do not use these to rewrite CRM / Collections shells.
 */

import { formatAsOf as formatAsOfDisplay, formatDate, formatMonth, parseDateParts } from "../format/display";

export type AlertSeverity = "Critical" | "Warning" | "Info";

export type ForecastKindLabel = "Rule" | "Trend" | "AI interpretation";

function parseCopyTimestamp(value: string | Date | null | undefined): {
  year: number;
  month: number;
  day: number | null;
  hasTime: boolean;
  hours: number;
  minutes: number;
} | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return {
      year: value.getUTCFullYear(),
      month: value.getUTCMonth() + 1,
      day: value.getUTCDate(),
      hasTime: true,
      hours: value.getUTCHours(),
      minutes: value.getUTCMinutes(),
    };
  }
  const text = String(value || "").trim();
  if (!text) return null;
  const ym = text.match(/^(\d{4})-(\d{2})$/);
  if (ym) {
    return {
      year: Number(ym[1]),
      month: Number(ym[2]),
      day: null,
      hasTime: false,
      hours: 0,
      minutes: 0,
    };
  }
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
  if (iso) {
    return {
      year: Number(iso[1]),
      month: Number(iso[2]),
      day: Number(iso[3]),
      hasTime: !!(iso[4] && iso[5]),
      hours: Number(iso[4] || 0),
      minutes: Number(iso[5] || 0),
    };
  }
  const js = new Date(text);
  if (!Number.isNaN(js.getTime()) && !/^\d{2}-\d{2}$/.test(text)) {
    return parseCopyTimestamp(js);
  }
  return null;
}

/** “Jan 2024” or “Mar 4, 2025”. Never raw JS dates or “24-01”. */
export function formatUiDate(value: string | Date | null | undefined): string {
  const parts = parseDateParts(value);
  if (!parts) return "";
  if (parts.day == null) return formatMonth(parts, "");
  return formatDate(value, "");
}

export function formatUiTimestamp(value: string | Date | null | undefined): string {
  const date = formatUiDate(value);
  if (!date) return "";
  const parts = parseCopyTimestamp(value);
  if (!parts || !parts.hasTime) return date;
  const hh = String(parts.hours).padStart(2, "0");
  const mm = String(parts.minutes).padStart(2, "0");
  return date + " " + hh + ":" + mm;
}

export function formatAsOf(value: string | Date | null | undefined): string {
  return formatAsOfDisplay(value, "As of —");
}

export function formatLastCalculated(value: string | Date | null | undefined): string {
  const stamp = formatUiTimestamp(value) || formatUiDate(value);
  return stamp ? "Last calculated " + stamp : "Last calculated —";
}

export function formatUiDateRange(start: string | null | undefined, end: string | null | undefined): string {
  const a = formatUiDate(start);
  const b = formatUiDate(end);
  if (a && b) return a + " → " + b;
  return a || b || "";
}

/** Stored labels stay critical/high/watch. UI shows Critical / Warning / Info only. */
export function formatAlertSeverity(value: string | null | undefined): AlertSeverity {
  const key = String(value || "").trim().toLowerCase();
  if (key === "critical" || key === "urgent") return "Critical";
  if (key === "high" || key === "warning" || key === "warn") return "Warning";
  return "Info";
}

export function formatForecastConfidence(band: string | null | undefined): string {
  const key = String(band || "").trim().toLowerCase();
  const label = key === "high" ? "High" : key === "low" ? "Low" : "Medium";
  return "Rule-based: " + label;
}

export function formatForecastKind(source: string | null | undefined): ForecastKindLabel {
  const key = String(source || "").trim().toLowerCase();
  if (key === "trend" || key === "trends") return "Trend";
  if (key === "ai" || key === "ask-mike" || key === "llm") return "AI interpretation";
  return "Rule";
}

export const COPY = {
  view: "View",
  exportBrief: "Export Brief",
  clearFilters: "Clear filters",
  save: "Save",
  archive: "Archive",
  continueEditing: "Continue editing",
  viewRawData: "View raw data",
  insufficientData: "Insufficient data",
  forecast: "Forecast",
  forecasts: "Forecasts",
  needsAttention: "Needs Attention",
  commandCenter: "Command Center",
  emptyHome: "No workspaces are available for this tenant yet. A master user can grant access in User Master.",
  emptyExceptions: "No exceptions on the books right now.",
  emptyForecasts: "No forecast signal from the current books.",
  ruleBasedConfidenceExplain:
    "Rule-based signal from recent sales consistency and volume, not a statistical probability.",
  unavailableExceptions: "Needs attention is unavailable. The books did not finish loading.",
  unavailableOverdue: "Overdue is unavailable.",
  unavailableGrowth: "Growth versus last year is unavailable.",
  unavailableForecasts: "Forecasts are unavailable.",
};
