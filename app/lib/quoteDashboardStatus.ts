/**
 * Quote-dashboard "open" truth used by Quotes KPIs, the 360 outstanding
 * card, and quote drilldown SQL. Converted wins, then expired by exp_date
 * vs America/New_York today, else Open. Do not use this for quote→order
 * conversion rates. Do not use this for CRM all_status.
 */

import { nyCalendarIso } from "./years";

export const QUOTE_DASHBOARD_CONVERTED = "Converted";
export const QUOTE_DASHBOARD_EXPIRED = "Expired";
export const QUOTE_DASHBOARD_OPEN = "Open";

export type QuoteDashboardStatus =
  | typeof QUOTE_DASHBOARD_CONVERTED
  | typeof QUOTE_DASHBOARD_EXPIRED
  | typeof QUOTE_DASHBOARD_OPEN;

/** Product "today" for quote expiry. Neon tagged SQL cannot bind this. */
export const QUOTE_DASHBOARD_TODAY_SQL = "(now() AT TIME ZONE 'America/New_York')::date";

/** Same CASE as loadOpenOrderDrilldown quote headers. */
export const QUOTE_DASHBOARD_STATUS_SQL =
  "CASE WHEN converted THEN 'Converted' WHEN exp_date IS NOT NULL AND exp_date < (now() AT TIME ZONE 'America/New_York')::date THEN 'Expired' ELSE 'Open' END";

export const QUOTE_DASHBOARD_DAYS_LEFT_SQL =
  "CASE WHEN exp_date IS NULL THEN NULL ELSE (exp_date - (now() AT TIME ZONE 'America/New_York')::date) END";

/** 360 open-quotes MiniTable cap. Raise, don't silently drop to 8. */
export const OPEN_QUOTE_TABLE_LIMIT = 50;

export function quoteExpCalendarIso(exp: Date): string {
  return exp.toISOString().slice(0, 10);
}

export function quoteDashboardDaysLeft(exp: Date | null | undefined, now: Date): number | null {
  if (!exp) return null;
  const expMs = Date.parse(quoteExpCalendarIso(exp) + "T00:00:00Z");
  const todayMs = Date.parse(nyCalendarIso(now) + "T00:00:00Z");
  return Math.round((expMs - todayMs) / 86400000);
}

export function quoteDashboardStatus(
  converted: boolean,
  exp: Date | null | undefined,
  now: Date
): QuoteDashboardStatus {
  if (converted) return QUOTE_DASHBOARD_CONVERTED;
  if (exp && quoteExpCalendarIso(exp) < nyCalendarIso(now)) return QUOTE_DASHBOARD_EXPIRED;
  return QUOTE_DASHBOARD_OPEN;
}

export function clipOpenQuoteTable(
  rows: unknown[] | null | undefined,
  matching?: unknown
): { recent: any[]; matching: number; truncated: boolean } {
  const list = Array.isArray(rows) ? rows : [];
  const recent = list.length > OPEN_QUOTE_TABLE_LIMIT ? list.slice(0, OPEN_QUOTE_TABLE_LIMIT) : list;
  const totalRaw = Number(matching);
  const total = Number.isFinite(totalRaw) && totalRaw > 0 ? Math.max(totalRaw, recent.length) : recent.length;
  return {
    recent: recent,
    matching: total,
    truncated: recent.length < total,
  };
}

export function isOpenQuoteDashboardStatus(status: string | null | undefined): boolean {
  return String(status || "") === QUOTE_DASHBOARD_OPEN;
}

export type QuoteDashboardKpiRow = {
  status: string;
  sales: number;
  gp: number;
};

export type QuoteDashboardKpis = {
  quoted: number;
  gp: number;
  gpPct: number;
  quotes: number;
  converted: number;
  expired: number;
  open: number;
  openQuoted: number;
  openQuotes: number;
  openGp: number;
  fulfilledPct: number;
  expiredPct: number;
  openPct: number;
};

export function emptyQuoteDashboardKpis(): QuoteDashboardKpis {
  return {
    quoted: 0,
    gp: 0,
    gpPct: 0,
    quotes: 0,
    converted: 0,
    expired: 0,
    open: 0,
    openQuoted: 0,
    openQuotes: 0,
    openGp: 0,
    fulfilledPct: 0,
    expiredPct: 0,
    openPct: 0,
  };
}

/** All-book conversion KPIs plus outstanding (open-only) totals. */
export function accumulateQuoteDashboardKpis(rows: QuoteDashboardKpiRow[]): QuoteDashboardKpis {
  const out = emptyQuoteDashboardKpis();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const sales = Number(row.sales) || 0;
    const gp = Number(row.gp) || 0;
    out.quotes += 1;
    out.quoted += sales;
    out.gp += gp;
    if (row.status === QUOTE_DASHBOARD_CONVERTED) out.converted += 1;
    else if (row.status === QUOTE_DASHBOARD_EXPIRED) out.expired += 1;
    else if (isOpenQuoteDashboardStatus(row.status)) {
      out.open += 1;
      out.openQuotes += 1;
      out.openQuoted += sales;
      out.openGp += gp;
    }
  }
  const total = out.quotes;
  out.gpPct = out.quoted > 0 ? (out.gp / out.quoted) * 100 : 0;
  out.fulfilledPct = total ? (out.converted / total) * 100 : 0;
  out.expiredPct = total ? (out.expired / total) * 100 : 0;
  out.openPct = total ? (out.open / total) * 100 : 0;
  return out;
}

/** Outstanding card: open quotes only. Never fall back to all-book quoted/quotes. */
export function outstandingQuoteTotals(kpis: {
  openQuoted?: unknown;
  openQuotes?: unknown;
  openGp?: unknown;
} | null | undefined): { sales: number; count: number; gp: number } {
  const src = kpis || {};
  return {
    sales: Number(src.openQuoted) || 0,
    count: Number(src.openQuotes) || 0,
    gp: Number(src.openGp) || 0,
  };
}
