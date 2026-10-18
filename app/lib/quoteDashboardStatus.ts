/**
 * Quote-dashboard "open" truth used by Open Quotes KPIs, the 360 outstanding
 * card, and quote drilldown SQL. Converted wins, then expired by exp_date
 * vs today, else Open. Do not use this for quote→order conversion rates.
 */

export const QUOTE_DASHBOARD_CONVERTED = "Converted";
export const QUOTE_DASHBOARD_EXPIRED = "Expired";
export const QUOTE_DASHBOARD_OPEN = "Open";

export type QuoteDashboardStatus =
  | typeof QUOTE_DASHBOARD_CONVERTED
  | typeof QUOTE_DASHBOARD_EXPIRED
  | typeof QUOTE_DASHBOARD_OPEN;

/** Same CASE as loadOpenOrderDrilldown quote headers. */
export const QUOTE_DASHBOARD_STATUS_SQL =
  "CASE WHEN converted THEN 'Converted' WHEN exp_date IS NOT NULL AND exp_date < CURRENT_DATE THEN 'Expired' ELSE 'Open' END";

export function quoteDashboardStatus(
  converted: boolean,
  exp: Date | null | undefined,
  now: Date
): QuoteDashboardStatus {
  if (converted) return QUOTE_DASHBOARD_CONVERTED;
  if (exp && exp.getTime() < now.getTime()) return QUOTE_DASHBOARD_EXPIRED;
  return QUOTE_DASHBOARD_OPEN;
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
