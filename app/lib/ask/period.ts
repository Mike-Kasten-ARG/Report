/**
 * Deterministic Ask period resolution in America/New_York.
 * Question keywords and explicit dates win over sidebar year/month.
 */

import {
  capIsoToNyToday,
  executiveWindows,
  explicitDateRange,
  nyCalendarIso,
  nyCalendarParts,
  parseExplicitIsoDay,
} from "../years";

export const ASK_PERIOD_TZ = "America/New_York";

export type AskPeriodKey =
  | "today"
  | "yesterday"
  | "mtd"
  | "qtd"
  | "ytd"
  | "last_month"
  | "custom"
  | "sidebar";

export type AskPeriod = {
  key: AskPeriodKey;
  label: string;
  startDate: string;
  endDate: string;
  sortDesc: boolean;
};

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoDay(year: number, month: number, day: number) {
  const max = lastDayOfMonth(year, month);
  const d = day > max ? max : day;
  return year + "-" + pad2(month) + "-" + pad2(d);
}

function parseYearNum(value: unknown): number | null {
  const n = parseInt(String(value == null ? "" : value).trim(), 10);
  if (!Number.isInteger(n) || n < 1900 || n > 2100) return null;
  return n;
}

function parseMonthNum(value: unknown): number | null {
  const n = parseInt(String(value == null ? "" : value).trim(), 10);
  if (!Number.isInteger(n) || n < 1 || n > 12) return null;
  return n;
}

export function wantsHighestSales(question: string) {
  return /\b(highest|top(?:\s+\d+)?|leading|best[- ]selling|rank(?:ed|ing)?)\b/i.test(String(question || ""));
}

export function askTopN(question: string): number | null {
  const m = String(question || "").match(/\btop\s+(\d+)\b/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  if (!Number.isInteger(n) || n < 1) return null;
  return n > 50 ? 50 : n;
}

export function isAskSalesBookQuestion(question: string) {
  const q = String(question || "")
    .trim()
    .toLowerCase();
  if (!q) return false;
  if (/\bscorecard\b|\b360\b|why is this down|gp%|gross profit %/.test(q)) return false;
  if (/\bytd\b/.test(q) && /\bmtd\b/.test(q)) return false;
  if (/\bsales\b/.test(q)) return true;
  if (/\b(salesmen|salesman|reps?)\b/.test(q) && /\b(highest|top|total|book)\b/.test(q)) return true;
  return false;
}

export function rangeFromYearMonth(year: unknown, month: unknown, now = new Date()) {
  const y = parseYearNum(year);
  const m = parseMonthNum(month);
  if (y && m) {
    return {
      startDate: isoDay(y, m, 1),
      endDate: capIsoToNyToday(isoDay(y, m, lastDayOfMonth(y, m)), now),
    };
  }
  if (y) {
    return {
      startDate: isoDay(y, 1, 1),
      endDate: capIsoToNyToday(isoDay(y, 12, 31), now),
    };
  }
  const ytd = executiveWindows(null, null, now);
  return { startDate: ytd.ytdStart, endDate: ytd.ytdEnd };
}

function qtdRange(now: Date) {
  const p = nyCalendarParts(now);
  const qStartMonth = Math.floor((p.month - 1) / 3) * 3 + 1;
  return {
    startDate: isoDay(p.year, qStartMonth, 1),
    endDate: nyCalendarIso(now),
  };
}

function lastMonthRange(now: Date) {
  const p = nyCalendarParts(now);
  let y = p.year;
  let m = p.month - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return {
    startDate: isoDay(y, m, 1),
    endDate: isoDay(y, m, lastDayOfMonth(y, m)),
  };
}

function findExplicitRange(question: string, now: Date) {
  const q = String(question || "");
  const pair = q.match(
    /\b(?:from|between)\s+(\d{4}-\d{2}-\d{2})\s+(?:to|through|thru|and|-)\s+(\d{4}-\d{2}-\d{2})\b/i
  );
  if (pair) {
    const range = explicitDateRange(pair[1], pair[2], now);
    if (range) return range;
  }
  const days = q.match(/\b(\d{4}-\d{2}-\d{2})\b/g);
  if (days && days.length >= 2) {
    const range = explicitDateRange(days[0], days[1], now);
    if (range) return range;
  }
  if (days && days.length === 1) {
    const day = parseExplicitIsoDay(days[0]);
    if (!day) return null;
    const end = capIsoToNyToday(day, now);
    if (day > end) return null;
    return { startDate: day, endDate: end };
  }
  return null;
}

function labeled(
  key: AskPeriodKey,
  label: string,
  startDate: string,
  endDate: string,
  sortDesc: boolean
): AskPeriod {
  return { key: key, label: label, startDate: startDate, endDate: endDate, sortDesc: sortDesc };
}

export function resolveAskPeriod(
  question: string,
  sidebar?: { year?: unknown; month?: unknown; from?: unknown; to?: unknown },
  now = new Date()
): AskPeriod {
  const sortDesc = wantsHighestSales(question);
  const q = String(question || "");
  const custom = findExplicitRange(q, now);
  if (custom) {
    return labeled(
      "custom",
      "Custom " + custom.startDate + "–" + custom.endDate,
      custom.startDate,
      custom.endDate,
      sortDesc
    );
  }

  if (/\btodays?\b|\bthis day\b/i.test(q)) {
    const day = nyCalendarIso(now);
    return labeled("today", "Today", day, day, sortDesc);
  }
  if (/\byesterday\b/i.test(q)) {
    const w = executiveWindows(null, null, now);
    return labeled("yesterday", "Yesterday", w.yesterday, w.yesterday, sortDesc);
  }
  if (/\b(?:mtd|month[- ]to[- ]date|this month)\b/i.test(q)) {
    const w = executiveWindows(null, null, now);
    return labeled("mtd", "MTD", w.mtdStart, w.mtdEnd, sortDesc);
  }
  if (/\b(?:qtd|quarter[- ]to[- ]date|this quarter)\b/i.test(q)) {
    const r = qtdRange(now);
    return labeled("qtd", "QTD", r.startDate, r.endDate, sortDesc);
  }
  if (/\b(?:ytd|year[- ]to[- ]date|this year)\b/i.test(q)) {
    const w = executiveWindows(null, null, now);
    return labeled("ytd", "YTD", w.ytdStart, w.ytdEnd, sortDesc);
  }
  if (/\blast month\b/i.test(q)) {
    const r = lastMonthRange(now);
    return labeled("last_month", "Last month", r.startDate, r.endDate, sortDesc);
  }

  const fromSidebar = sidebar && sidebar.from != null ? String(sidebar.from) : "";
  const toSidebar = sidebar && sidebar.to != null ? String(sidebar.to) : "";
  const sidebarExplicit = explicitDateRange(fromSidebar, toSidebar, now);
  if (sidebarExplicit) {
    return labeled(
      "custom",
      "Custom " + sidebarExplicit.startDate + "–" + sidebarExplicit.endDate,
      sidebarExplicit.startDate,
      sidebarExplicit.endDate,
      sortDesc
    );
  }

  const range = rangeFromYearMonth(sidebar && sidebar.year, sidebar && sidebar.month, now);
  const y = parseYearNum(sidebar && sidebar.year);
  const m = parseMonthNum(sidebar && sidebar.month);
  if (y && m) return labeled("sidebar", isoDay(y, m, 1).slice(0, 7), range.startDate, range.endDate, sortDesc);
  return labeled("ytd", "YTD", range.startDate, range.endDate, sortDesc);
}
