/**
 * Deterministic Ask period resolution in America/New_York.
 * Question keywords and explicit dates win over sidebar year/month.
 * Unknown phrasing never silently becomes YTD — it is labeled Assumed.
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
  | "this_week"
  | "last_week"
  | "last_n_days"
  | "mtd"
  | "qtd"
  | "ytd"
  | "last_month"
  | "last_year"
  | "month"
  | "quarter"
  | "custom"
  | "sidebar";

export type AskPeriod = {
  key: AskPeriodKey;
  label: string;
  startDate: string;
  endDate: string;
  sortDesc: boolean;
  assumed?: boolean;
};

const MONTH_NAMES: Array<{ re: RegExp; month: number; label: string }> = [
  { re: /\bjan(?:uary)?\b/i, month: 1, label: "January" },
  { re: /\bfeb(?:ruary)?\b/i, month: 2, label: "February" },
  { re: /\bmar(?:ch)?\b/i, month: 3, label: "March" },
  { re: /\bapr(?:il)?\b/i, month: 4, label: "April" },
  { re: /\bmay\s+\d{4}\b|\bsales\s+may\b|\bin\s+may\b/i, month: 5, label: "May" },
  { re: /\bjun(?:e)?\b/i, month: 6, label: "June" },
  { re: /\bjul(?:y)?\b/i, month: 7, label: "July" },
  { re: /\baug(?:ust)?\b/i, month: 8, label: "August" },
  { re: /\bsep(?:t(?:ember)?)?\b/i, month: 9, label: "September" },
  { re: /\boct(?:ober)?\b/i, month: 10, label: "October" },
  { re: /\bnov(?:ember)?\b/i, month: 11, label: "November" },
  { re: /\bdec(?:ember)?\b/i, month: 12, label: "December" },
];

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

function addIsoDays(iso: string, days: number) {
  const y = parseInt(iso.slice(0, 4), 10);
  const m = parseInt(iso.slice(5, 7), 10);
  const d = parseInt(iso.slice(8, 10), 10);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return isoDay(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Monday on or before an America/New_York calendar ISO date (CPO: this week). */
export function mondayOnOrBefore(iso: string) {
  const y = parseInt(iso.slice(0, 4), 10);
  const m = parseInt(iso.slice(5, 7), 10);
  const d = parseInt(iso.slice(8, 10), 10);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const back = dow === 0 ? 6 : dow - 1;
  return addIsoDays(iso, -back);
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

export function isAskTopCustomersQuestion(question: string) {
  return /\btop(?:\s+\d+)?\s+customers?\b/i.test(String(question || ""));
}

export function isAskByBranchQuestion(question: string) {
  const q = String(question || "")
    .trim()
    .toLowerCase();
  if (!q) return false;
  if (!/\b(?:sales|revenue|invoiced)\b/.test(q)) return false;
  return /\bby\s+branch(?:es)?\b/.test(q);
}

const MONTH_NAME_TOKEN =
  /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i;

const NAMED_REP_STOP: Record<string, true> = {
  sales: true,
  sale: true,
  sell: true,
  sold: true,
  how: true,
  much: true,
  did: true,
  we: true,
  have: true,
  the: true,
  for: true,
  this: true,
  last: true,
  month: true,
  year: true,
  week: true,
  today: true,
  yesterday: true,
  yday: true,
  ytd: true,
  mtd: true,
  qtd: true,
  by: true,
  rep: true,
  reps: true,
  salesman: true,
  salesmen: true,
  top: true,
  highest: true,
  total: true,
  book: true,
  what: true,
  were: true,
  was: true,
  on: true,
  from: true,
  to: true,
  through: true,
  please: true,
  looking: true,
  are: true,
  our: true,
  a: true,
  an: true,
  in: true,
  of: true,
  and: true,
  or: true,
  compare: true,
  my: true,
  me: true,
  show: true,
  including: true,
  vs: true,
  versus: true,
  everyone: true,
  company: true,
};

const ASK_TENANT_TAGS = ["cpg", "bf", "sup", "yb", "ss"];

/** Tenant tag the question names that is outside this session's TenantScope. */
export function deniedAskTenantFromQuestion(question: string, tenantTags?: string[] | null): string | null {
  const q = String(question || "");
  if (!q || !Array.isArray(tenantTags)) return null;
  const allowed: Record<string, true> = {};
  const tags = tenantTags;
  for (let i = 0; i < tags.length; i++) {
    const tag = String(tags[i] || "")
      .trim()
      .toLowerCase();
    if (tag) allowed[tag] = true;
  }
  for (let i = 0; i < ASK_TENANT_TAGS.length; i++) {
    const tag = ASK_TENANT_TAGS[i];
    if (allowed[tag]) continue;
    const re = new RegExp("\\b" + tag + "\\b", "i");
    if (re.test(q)) return tag.toUpperCase();
  }
  return null;
}

export function askDeniedTenantMessage(tag: string) {
  const name = String(tag || "")
    .trim()
    .toUpperCase();
  if (!name) return "You don't have access to that tenant";
  return "You don't have access to " + name;
}

function looksLikePersonName(raw: string) {
  const tokens = String(raw || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length < 2) return false;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i].replace(/[.,]+$/g, "");
    if (!tok || MONTH_NAME_TOKEN.test(tok) || NAMED_REP_STOP[tok.toLowerCase()]) return false;
    if (!/^[a-z][a-z.\x27-]*$/i.test(tok)) return false;
  }
  return true;
}

/** Two-word (or more) salesman name the user asked about, or null. */
export function namedRepFromQuestion(question: string): string | null {
  const q = String(question || "").trim();
  if (!q) return null;
  const patterns = [
    /\bsales for\s+([a-z][a-z.\x27-]+(?:\s+[a-z][a-z.\x27-]+)+?)(?=\s+(?:ytd|mtd|qtd|today|yesterday|yday|this|last|on\b|from\b|in\b)|$)/i,
    /\bhow much did\s+([a-z][a-z.\x27-]+(?:\s+[a-z][a-z.\x27-]+)+)\s+sell\b/i,
    /\bwhat did\s+([a-z][a-z.\x27-]+(?:\s+[a-z][a-z.\x27-]+)+)\s+sell\b/i,
    /\bincluding\s+([a-z][a-z.\x27-]+(?:\s+[a-z][a-z.\x27-]+)+?)(?=\s+(?:ytd|mtd|qtd|today|yesterday|yday|this|last|on\b|from\b|in\b)|$)/i,
    /\b(?:to|vs|versus)\s+([a-z][a-z.\x27-]+(?:\s+[a-z][a-z.\x27-]+)+?)(?=\s+(?:ytd|mtd|qtd|today|yesterday|yday|this|last|on\b|from\b|in\b)|$)/i,
    /^([a-z][a-z.\x27-]+\s+[a-z][a-z.\x27-]+)\s+sales\b/i,
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = q.match(patterns[i]);
    if (!m) continue;
    const name = String(m[1] || "")
      .trim()
      .replace(/\s+/g, " ");
    if (looksLikePersonName(name)) return name;
  }
  return null;
}

export function isAskSalesBookQuestion(question: string) {
  const q = String(question || "")
    .trim()
    .toLowerCase();
  if (!q) return false;
  if (/\bscorecard\b|\b360\b|gp%|gross profit %/.test(q)) return false;
  if (/\bwhy\b/.test(q) && /\b(down|drop|slip|fall)\b/.test(q)) return false;
  if (isAskTopCustomersQuestion(q)) return false;
  if (isAskByBranchQuestion(q)) return false;
  if (/\b(?:vs|versus|against)\s+budget\b|\bsales\s+vs\s+budget\b/.test(q)) return false;
  if (/\bytd\b/.test(q) && /\bmtd\b/.test(q)) return false;
  if (/\bslaes\b/.test(q)) return true;
  if (/\bhow much did we sell\b|\bhow much have we sold\b|\bdid we sell\b/.test(q)) return true;
  if (/\bhow much did\b/.test(q) && /\bsell\b/.test(q)) return true;
  if (/\bwhat did\b/.test(q) && /\bsell\b/.test(q)) return true;
  if (/\brevenue\b/.test(q) && !/\bgl\b/.test(q)) return true;
  if (/\binvoiced\b/.test(q)) return true;
  if (/\b(salesmen|salesman|reps?)\b/.test(q) && /\b(highest|top|total|book|by)\b/.test(q)) return true;
  if (namedRepFromQuestion(question)) return true;
  if (!/\bsales\b/.test(q)) return false;
  if (
    /\b(today|todays|yesterday|yday|this week|last week|this month|last month|this year|last year|mtd|ytd|qtd|this quarter|q[1-4]|total|by salesman|by salesmen|by rep|by reps|last\s+\d+\s*d(?:ays?)?|past\s+\d+\s*d(?:ays?)?)\b/.test(
      q
    )
  ) {
    return true;
  }
  if (
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/.test(
      q
    )
  ) {
    return true;
  }
  if (/\b(?:last|past)\s+\d+\s*d(?:ays?)?\b/.test(q)) return true;
  if (/\b\d{4}-\d{2}-\d{2}\b/.test(q) || /\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/.test(q)) return true;
  if (/^(?:how are )?sales(?: looking)?(?: please)?$/.test(q)) return true;
  return false;
}

/** Lock sidebar year/month only for sales-book questions with an explicit period. */
export function askPeriodLocked(period: AskPeriod, salesBookQuestion: boolean) {
  return !!salesBookQuestion && !period.assumed;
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

function namedMonthRange(month: number, year: number | null, now: Date) {
  const p = nyCalendarParts(now);
  const y = year || p.year;
  const startDate = isoDay(y, month, 1);
  const endDate = capIsoToNyToday(isoDay(y, month, lastDayOfMonth(y, month)), now);
  return { startDate: startDate, endDate: endDate };
}

function quarterRange(quarter: number, year: number | null, now: Date) {
  const p = nyCalendarParts(now);
  const y = year || p.year;
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  return {
    startDate: isoDay(y, startMonth, 1),
    endDate: capIsoToNyToday(isoDay(y, endMonth, lastDayOfMonth(y, endMonth)), now),
  };
}

function findNamedMonth(question: string, now: Date) {
  const q = String(question || "");
  for (let i = 0; i < MONTH_NAMES.length; i++) {
    const row = MONTH_NAMES[i];
    const m = q.match(row.re);
    if (!m || m.index == null) continue;
    const after = q.slice(m.index + m[0].length);
    const yearHit = after.match(/^\s+(\d{4})\b/);
    const year = yearHit ? parseYearNum(yearHit[1]) : null;
    const range = namedMonthRange(row.month, year, now);
    const label = year ? row.label + " " + year : row.label + " " + nyCalendarParts(now).year;
    return { label: label, startDate: range.startDate, endDate: range.endDate };
  }
  return null;
}

function parseUsDate(raw: string): string | null {
  const m = String(raw || "")
    .trim()
    .match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2}|\d{4})$/);
  if (!m) return null;
  const month = parseInt(m[1], 10);
  const day = parseInt(m[2], 10);
  let year = parseInt(m[3], 10);
  if (m[3].length === 2) year += 2000;
  if (!Number.isInteger(year) || year < 1900 || year > 2100) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = isoDay(year, month, day);
  if (parseInt(iso.slice(5, 7), 10) !== month) return null;
  if (parseInt(iso.slice(8, 10), 10) !== day) return null;
  return iso;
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
  const usPair = q.match(
    /\b(?:from|between)\s+(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\s+(?:to|through|thru|and|-)\s+(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\b/i
  );
  if (usPair) {
    const from = parseUsDate(usPair[1]);
    const to = parseUsDate(usPair[2]);
    if (from && to) {
      const range = explicitDateRange(from, to, now);
      if (range) return range;
    }
  }
  const usDays = q.match(/\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\b/g);
  if (usDays && usDays.length >= 2) {
    const from = parseUsDate(usDays[0]);
    const to = parseUsDate(usDays[1]);
    if (from && to) {
      const range = explicitDateRange(from, to, now);
      if (range) return range;
    }
  }
  if (usDays && usDays.length === 1) {
    const day = parseUsDate(usDays[0]);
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
  sortDesc: boolean,
  assumed?: boolean
): AskPeriod {
  const period: AskPeriod = {
    key: key,
    label: label,
    startDate: startDate,
    endDate: endDate,
    sortDesc: sortDesc,
  };
  if (assumed) period.assumed = true;
  return period;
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

  if (
    /\b(?:ytd|year[- ]to[- ]date)\b(?:\s+\w+){0,6}\s+through\s+today\b|\bthrough\s+today\b(?:\s+\w+){0,6}\s+(?:ytd|year[- ]to[- ]date)\b/i.test(
      q
    )
  ) {
    const w = executiveWindows(null, null, now);
    return labeled("ytd", "YTD", w.ytdStart, w.ytdEnd, sortDesc);
  }
  if (/\btodays?\b|\bthis day\b/i.test(q)) {
    const day = nyCalendarIso(now);
    return labeled("today", "Today", day, day, sortDesc);
  }
  if (/\byesterday\b|\byday\b/i.test(q)) {
    const w = executiveWindows(null, null, now);
    return labeled("yesterday", "Yesterday", w.yesterday, w.yesterday, sortDesc);
  }
  if (/\bthis week\b/i.test(q)) {
    const today = nyCalendarIso(now);
    const start = mondayOnOrBefore(today);
    return labeled("this_week", "This week", start, today, sortDesc);
  }
  if (/\blast week\b/i.test(q)) {
    const today = nyCalendarIso(now);
    const thisMon = mondayOnOrBefore(today);
    const lastMon = addIsoDays(thisMon, -7);
    const lastSun = addIsoDays(thisMon, -1);
    return labeled("last_week", "Last week", lastMon, lastSun, sortDesc);
  }
  const lastNDays = q.match(
    /\b(?:(?:over|in|for|during)\s+(?:the\s+)?)?(?:last|past)\s+(\d+)\s*d(?:ays?)?\b/i
  );
  if (lastNDays) {
    const n = parseInt(lastNDays[1], 10);
    if (Number.isInteger(n) && n >= 1 && n <= 366) {
      const today = nyCalendarIso(now);
      const start = addIsoDays(today, -(n - 1));
      return labeled("last_n_days", "Last " + n + " days", start, today, sortDesc);
    }
  }
  if (/\b(?:mtd|month[- ]to[- ]date|this month)\b/i.test(q)) {
    const w = executiveWindows(null, null, now);
    return labeled("mtd", "MTD", w.mtdStart, w.mtdEnd, sortDesc);
  }
  const named = findNamedMonth(q, now);
  if (named) {
    return labeled("month", named.label, named.startDate, named.endDate, sortDesc);
  }
  const qn = q.match(/\bQ([1-4])(?:\s+(\d{4}))?\b/i);
  if (qn) {
    const quarter = parseInt(qn[1], 10);
    const year = qn[2] ? parseYearNum(qn[2]) : null;
    const r = quarterRange(quarter, year, now);
    const label = "Q" + quarter + (year ? " " + year : " " + nyCalendarParts(now).year);
    return labeled("quarter", label, r.startDate, r.endDate, sortDesc);
  }
  if (/\b(?:qtd|quarter[- ]to[- ]date|this quarter)\b/i.test(q)) {
    const r = qtdRange(now);
    return labeled("qtd", "QTD", r.startDate, r.endDate, sortDesc);
  }
  if (/\blast year\b/i.test(q)) {
    const p = nyCalendarParts(now);
    const y = p.year - 1;
    return labeled("last_year", "Last year", isoDay(y, 1, 1), isoDay(y, 12, 31), sortDesc);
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
      "Assumed custom " + sidebarExplicit.startDate + "–" + sidebarExplicit.endDate + " (sidebar from/to)",
      sidebarExplicit.startDate,
      sidebarExplicit.endDate,
      sortDesc,
      true
    );
  }

  const range = rangeFromYearMonth(sidebar && sidebar.year, sidebar && sidebar.month, now);
  const y = parseYearNum(sidebar && sidebar.year);
  const m = parseMonthNum(sidebar && sidebar.month);
  if (y && m) {
    return labeled(
      "sidebar",
      "Assumed " + isoDay(y, m, 1).slice(0, 7) + " (sidebar year/month; " + range.startDate + " to " + range.endDate + ")",
      range.startDate,
      range.endDate,
      sortDesc,
      true
    );
  }
  return labeled(
    "ytd",
    "Assumed YTD (" + range.startDate + " to " + range.endDate + "; no period in the question)",
    range.startDate,
    range.endDate,
    sortDesc,
    true
  );
}
