/**
 * Customer 360 YTD / LYTD card values and dated invoice drill links.
 *
 * Score / rank stay on the customer scorecard. This module only maps period
 * windows, card dollars, and /invoice-dash/drilldown from/to query params.
 */

import { dashHref } from "../dashHref";
import { growthPctFromSpans } from "../growthPct";
import { formatDate } from "../format/display";
import { yoyYearWindow } from "../years";
import type { Mikes360Filters } from "./assemble";
import { customerVariancePeriod, type CustomerVariancePeriod } from "./customerVariance";

export type Customer360Period = CustomerVariancePeriod;

export type Customer360SalesCards = {
  ytd: number;
  lytd: number;
  growth: number;
  growthPct: number | null;
  gp: number;
  gpPct: number | null;
  invoices: number;
  lytdInvoices: number;
  lytdGp: number;
  lytdGpPct: number | null;
  vsLabel: string;
  currentKind: "YTD" | "MTD";
  currentLabel: string;
  priorLabel: string;
  ytdStart: string;
  ytdEnd: string;
  lytdStart: string;
  lytdEnd: string;
  salesTitle: string;
  priorSalesTitle: string;
  gpTitle: string;
};

export type Customer360InvoiceHrefs = {
  invoices: string;
  lytdInvoices: string;
};

export type InvoicePeriodRow = {
  invDate: string;
  mdse: number;
  gp: number;
};

function asNumber(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function filterYearMonth(year: unknown, month: unknown): {
  year: number | null;
  month: number | null;
} {
  const y = parseInt(String(year == null ? "" : year), 10);
  const m = parseInt(String(month == null ? "" : month), 10);
  return {
    year: Number.isInteger(y) && y >= 1900 && y <= 2100 ? y : null,
    month: Number.isInteger(m) && m >= 1 && m <= 12 ? m : null,
  };
}

export function customer360Period(year: unknown, month: unknown, now?: Date): Customer360Period {
  const parsed = filterYearMonth(year, month);
  return customerVariancePeriod(parsed.year, parsed.month, now || new Date());
}

/** Sidebar year control. Empty year is the three-year book, not the YTD cards. */
export function sidebarScopeLabel(year: unknown, month: unknown, now = new Date()): string {
  const parsed = filterYearMonth(year, month);
  if (parsed.year && parsed.month) return "Month " + parsed.month + " " + parsed.year;
  if (parsed.year) return "Calendar year " + String(parsed.year);
  const yoy = yoyYearWindow(now);
  return "Last 3 years · " + formatDate(yoy.startDate) + " – " + formatDate(yoy.endDate);
}

/**
 * Scorecard sales, GP%, on-time, and quotes follow the sidebar range.
 * Growth inside that score is the YTD / LYTD span on the sales cards.
 */
export function scorecardDriverPeriod(year: unknown, month: unknown, salesLabel?: string | null, now = new Date()): string {
  const growth = salesLabel && String(salesLabel).trim() ? String(salesLabel).trim() : "YTD vs prior-year YTD";
  return "Sales, GP%, on-time, and quotes · " + sidebarScopeLabel(year, month, now) + ". Growth · " + growth + ".";
}

/** Margin within one explicit window. Null when revenue is 0. */
export function customer360GpPct(revenue: unknown, gp: unknown): number | null {
  const sales = asNumber(revenue);
  if (!(sales > 0)) return null;
  return (asNumber(gp) / sales) * 100;
}

export function invoiceTotalsInRange(rows: InvoicePeriodRow[], from: string, to: string) {
  let revenue = 0;
  let gp = 0;
  let count = 0;
  for (let i = 0; i < rows.length; i++) {
    const day = String(rows[i].invDate || "").slice(0, 10);
    if (day >= from && day <= to) {
      revenue += asNumber(rows[i].mdse);
      gp += asNumber(rows[i].gp);
      count += 1;
    }
  }
  return { revenue: revenue, gp: gp, count: count, gpPct: customer360GpPct(revenue, gp) };
}

export function customer360InvoiceDrillHref(
  filters: Mikes360Filters,
  cust: string,
  from: string,
  to: string
) {
  return dashHref("/invoice-dash/drilldown", filters, {
    metric: "invoices",
    cust: cust,
    from: from,
    to: to,
  });
}

export function hrefFromTo(href: string): { from: string | null; to: string | null; cust: string | null } {
  const qAt = String(href || "").indexOf("?");
  const params = new URLSearchParams(qAt >= 0 ? href.slice(qAt + 1) : "");
  return {
    from: params.get("from"),
    to: params.get("to"),
    cust: params.get("cust") || params.get("customer"),
  };
}

/**
 * YTD-labelled cards must use YTD-window revenue / GP / invoice count.
 * Never pass sidebar-range `selected.gp` / `selected.invoices` as ytdGp.
 */
export function buildCustomer360SalesCards(opts: {
  period: Customer360Period;
  ytd: unknown;
  lytd: unknown;
  ytdGp: unknown;
  lytdGp?: unknown;
  ytdInvoices: unknown;
  lytdInvoices?: unknown;
  growth?: unknown;
  growthPct?: unknown;
}): Customer360SalesCards {
  const ytd = asNumber(opts.ytd);
  const lytd = asNumber(opts.lytd);
  const gp = asNumber(opts.ytdGp);
  const lytdGp = asNumber(opts.lytdGp);
  const kind = opts.period.currentKind;
  const spanGrowth = growthPctFromSpans(ytd, lytd);
  const growthPct =
    spanGrowth != null
      ? spanGrowth
      : opts.growthPct != null && Number.isFinite(Number(opts.growthPct))
        ? Number(opts.growthPct)
        : null;
  return {
    ytd: ytd,
    lytd: lytd,
    growth: asNumber(opts.growth),
    growthPct: growthPct,
    gp: gp,
    gpPct: customer360GpPct(ytd, gp),
    invoices: asNumber(opts.ytdInvoices),
    lytdInvoices: asNumber(opts.lytdInvoices),
    lytdGp: lytdGp,
    lytdGpPct: customer360GpPct(lytd, lytdGp),
    vsLabel: opts.period.vsLabel,
    currentKind: kind,
    currentLabel: opts.period.currentLabel,
    priorLabel: opts.period.priorLabel,
    ytdStart: opts.period.ytdStart,
    ytdEnd: opts.period.ytdEnd,
    lytdStart: opts.period.lytdStart,
    lytdEnd: opts.period.lytdEnd,
    salesTitle: kind + " sales",
    priorSalesTitle: (kind === "MTD" ? "LMTD" : "LYTD") + " sales",
    gpTitle: kind + " GP",
  };
}

export function buildCustomer360InvoiceHrefs(
  filters: Mikes360Filters,
  cust: string,
  period: Customer360Period
): Customer360InvoiceHrefs {
  return {
    invoices: customer360InvoiceDrillHref(filters, cust, period.ytdStart, period.ytdEnd),
    lytdInvoices: customer360InvoiceDrillHref(filters, cust, period.lytdStart, period.lytdEnd),
  };
}

export type Customer360DrillTotals = { revenue: number; gp: number; rows: number };

/** Dated invoice-drill totals. Null when the drill failed or was skipped. */
export function periodTotalsOf(drill: unknown): Customer360DrillTotals | null {
  if (!drill || typeof drill !== "object") return null;
  const rec = drill as { error?: unknown; totals?: { revenue?: unknown; gp?: unknown; rows?: unknown } };
  if (rec.error || !rec.totals) return null;
  return {
    revenue: asNumber(rec.totals.revenue),
    gp: asNumber(rec.totals.gp),
    rows: asNumber(rec.totals.rows),
  };
}

/**
 * Card dollars from dated drill totals (same window as the drill href).
 * Falls back to scorecard ytd/lytd sales only — never sidebar-range gp/invoices.
 */
export function salesCardsFrom360Sources(opts: {
  period: Customer360Period;
  selected?: {
    ytd?: unknown;
    lytd?: unknown;
    growth?: unknown;
    growthPct?: unknown;
    gp?: unknown;
    invoices?: unknown;
  } | null;
  ytdTotals?: Customer360DrillTotals | null;
  lytdTotals?: Customer360DrillTotals | null;
}) {
  const selected = opts.selected || {};
  return buildCustomer360SalesCards({
    period: opts.period,
    ytd: opts.ytdTotals ? opts.ytdTotals.revenue : selected.ytd,
    lytd: opts.lytdTotals ? opts.lytdTotals.revenue : selected.lytd,
    ytdGp: opts.ytdTotals ? opts.ytdTotals.gp : 0,
    lytdGp: opts.lytdTotals ? opts.lytdTotals.gp : 0,
    ytdInvoices: opts.ytdTotals ? opts.ytdTotals.rows : 0,
    lytdInvoices: opts.lytdTotals ? opts.lytdTotals.rows : 0,
    growth: selected.growth,
    growthPct: selected.growthPct,
  });
}
