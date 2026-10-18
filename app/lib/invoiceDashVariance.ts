/**
 * Invoice Dash rollup only (MoM / YoY by salesman and customer).
 * Do not import from Mike's 360 / CRM Account variance — that is Coder 5's lane.
 * Windows reuse years.ts (ytdLytdWindow / executiveWindows). Pct math matches
 * productLine360 / salesman360 on main: ((curr - prior) / prior) * 100, 1 decimal.
 */
import { PICK_ONE_TENANT, TENANT_NOT_IN_MEMBERSHIPS } from "./tenantScopeConstants";
import { executiveWindows, monthShortLabel, ytdLytdWindow } from "./years";

export type VarianceCompare = "mom" | "yoy";
export type VarianceBy = "salesman" | "customer";
export type VarianceSortKey = "name" | "current" | "prior" | "delta" | "pct" | "invoices";
export type VarianceSortDir = "asc" | "desc";

export const INVOICE_VARIANCE_SALESMAN_LIMIT = 50;
export const INVOICE_VARIANCE_CUSTOMER_LIMIT = 80;
export const INVOICE_VARIANCE_BREAKDOWN_LIMIT = 12;
export const INVOICE_VARIANCE_SEARCH_MAX = 80;

export type InvoiceVarianceWindows = {
  compare: VarianceCompare;
  currentStart: string;
  currentEnd: string;
  priorStart: string;
  priorEnd: string;
  currentLabel: string;
  priorLabel: string;
  vsLabel: string;
};

export type InvoiceVarianceRow = {
  id: string;
  name: string;
  slsmanCodes?: string[];
  tenantTag?: string;
  tenant?: string;
  current: number;
  prior: number;
  delta: number;
  pct: number | null;
  invoices: number;
  priorInvoices: number;
  down: boolean;
};

export type InvoiceVarianceBreakdown = {
  products: InvoiceVarianceRow[];
  productLines: InvoiceVarianceRow[];
};

export function parseVarianceCompare(raw: string | null | undefined): VarianceCompare {
  return String(raw || "").trim().toLowerCase() === "yoy" ? "yoy" : "mom";
}

export function parseVarianceBy(raw: string | null | undefined): VarianceBy {
  return String(raw || "").trim().toLowerCase() === "customer" ? "customer" : "salesman";
}

/** Combined customer drill must name one tenant in scope. Missing → 400; outside scope → 403. */
export function resolveVarianceCustomerTenant(
  scope: { mode: string; tenantTags: string[] },
  by: string,
  tenantTag: string | null | undefined
): { ok: true; tenantTag: string | null } | { ok: false; status: number; error: string } {
  const tag = String(tenantTag || "").trim();
  if (tag && scope.tenantTags.indexOf(tag) < 0) {
    return { ok: false, status: 403, error: TENANT_NOT_IN_MEMBERSHIPS };
  }
  if (by === "customer" && scope.mode === "combined" && !tag) {
    return { ok: false, status: 400, error: PICK_ONE_TENANT };
  }
  return { ok: true, tenantTag: tag || null };
}

/** Trimmed Find-customer / Find-salesman box. Caps length; does not hit Hermes. */
export function parseVarianceSearch(raw: string | null | undefined): string {
  return String(raw || "").trim().slice(0, INVOICE_VARIANCE_SEARCH_MAX);
}

/** Parameterized LIKE needle, or null when the box is empty. Strips % _ \. */
export function varianceSearchLike(raw: string | null | undefined): string | null {
  const q = parseVarianceSearch(raw).replace(/[%_\\]/g, "");
  if (!q) return null;
  return "%" + q + "%";
}

export function rowMatchesVarianceSearch(row: InvoiceVarianceRow, raw: string | null | undefined): boolean {
  const needle = parseVarianceSearch(raw).toLowerCase();
  if (!needle) return true;
  return row.name.toLowerCase().indexOf(needle) >= 0 || row.id.toLowerCase().indexOf(needle) >= 0;
}

/** Client-side typeahead: match customer/salesman name or number. */
export function filterVarianceRows(rows: InvoiceVarianceRow[], raw: string | null | undefined): InvoiceVarianceRow[] {
  const needle = parseVarianceSearch(raw);
  if (!needle) return rows;
  const out: InvoiceVarianceRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rowMatchesVarianceSearch(rows[i], needle)) out.push(rows[i]);
  }
  return out;
}

function isoMonthParts(iso: string) {
  return {
    year: parseInt(iso.slice(0, 4), 10) || 0,
    month: parseInt(iso.slice(5, 7), 10) || 0,
  };
}

/** MoM = MTD vs last-month-to-date. YoY = YTD/LMTD vs the same span last year. */
export function invoiceDashWindows(
  compare: VarianceCompare,
  year: number | null,
  month: number | null,
  now = new Date()
): InvoiceVarianceWindows {
  if (compare === "mom") {
    const w = executiveWindows(year, month, now);
    const prior = isoMonthParts(w.lmtdStart);
    return {
      compare: "mom",
      currentStart: w.mtdStart,
      currentEnd: w.mtdEnd,
      priorStart: w.lmtdStart,
      priorEnd: w.lmtdEnd,
      currentLabel: monthShortLabel(w.year, w.month),
      priorLabel: monthShortLabel(prior.year, prior.month),
      vsLabel: "MoM",
    };
  }
  const y = ytdLytdWindow(year, month, now);
  if (month) {
    return {
      compare: "yoy",
      currentStart: y.ytdStart,
      currentEnd: y.ytdEnd,
      priorStart: y.lytdStart,
      priorEnd: y.lytdEnd,
      currentLabel: monthShortLabel(y.compareYear, month),
      priorLabel: monthShortLabel(y.priorYear, month),
      vsLabel: y.vsLabel,
    };
  }
  return {
    compare: "yoy",
    currentStart: y.ytdStart,
    currentEnd: y.ytdEnd,
    priorStart: y.lytdStart,
    priorEnd: y.lytdEnd,
    currentLabel: "YTD " + y.compareYear,
    priorLabel: "YTD " + y.priorYear,
    vsLabel: y.vsLabel,
  };
}

/** Same 1-decimal YoY math as productLine360 / salesman360 on main. */
export function variancePct(current: number, prior: number): number | null {
  if (prior > 0) return Math.round(((current - prior) / prior) * 1000) / 10;
  return null;
}

export function shapeVarianceRow(input: {
  id?: unknown;
  name?: unknown;
  slsmanCodes?: unknown;
  slsman_codes?: unknown;
  current?: unknown;
  prior?: unknown;
  invoices?: unknown;
  priorInvoices?: unknown;
}): InvoiceVarianceRow | null {
  const id = String(input.id || "").trim();
  if (!id) return null;
  const current = Number(input.current) || 0;
  const prior = Number(input.prior) || 0;
  if (current === 0 && prior === 0) return null;
  const delta = Math.round((current - prior) * 100) / 100;
  const rawCodes = input.slsmanCodes != null ? input.slsmanCodes : input.slsman_codes;
  const slsmanCodes = Array.isArray(rawCodes)
    ? rawCodes.map(function (code) { return String(code || "").trim(); }).filter(Boolean)
    : String(rawCodes || "")
        .split(",")
        .map(function (code) { return code.trim(); })
        .filter(Boolean);
  return {
    id: id,
    name: String(input.name || id).trim() || id,
    slsmanCodes: slsmanCodes.length ? slsmanCodes : undefined,
    current: current,
    prior: prior,
    delta: delta,
    pct: variancePct(current, prior),
    invoices: Number(input.invoices) || 0,
    priorInvoices: Number(input.priorInvoices) || 0,
    down: delta < 0,
  };
}

export function shapeVarianceRows(raw: any[]): InvoiceVarianceRow[] {
  const out: InvoiceVarianceRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = shapeVarianceRow({
      id: raw[i].id,
      name: raw[i].name,
      slsman_codes: raw[i].slsman_codes != null ? raw[i].slsman_codes : raw[i].slsmanCodes,
      current: raw[i].current,
      prior: raw[i].prior,
      invoices: raw[i].invoices,
      priorInvoices: raw[i].prior_invoices,
    });
    if (row) out.push(row);
  }
  return sortVarianceRowsDefault(out);
}

function pctSortValue(row: InvoiceVarianceRow, downs: boolean) {
  if (row.pct != null && Number.isFinite(row.pct)) return row.pct;
  return downs ? 0 : 1;
}

function cmpNum(a: number, b: number) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function cmpName(a: InvoiceVarianceRow, b: InvoiceVarianceRow) {
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

/** Downs first, then worst % / $, then ups by largest % / $. */
export function sortVarianceRowsDefault(rows: InvoiceVarianceRow[]): InvoiceVarianceRow[] {
  const out = rows.slice();
  out.sort(function (a, b) {
    if (a.down !== b.down) return a.down ? -1 : 1;
    if (a.down) {
      const pct = cmpNum(pctSortValue(a, true), pctSortValue(b, true));
      if (pct) return pct;
      const delta = cmpNum(a.delta, b.delta);
      if (delta) return delta;
      return cmpName(a, b);
    }
    const pct = cmpNum(pctSortValue(b, false), pctSortValue(a, false));
    if (pct) return pct;
    const delta = cmpNum(b.delta, a.delta);
    if (delta) return delta;
    return cmpName(a, b);
  });
  return out;
}

export function sortVarianceRows(
  rows: InvoiceVarianceRow[],
  key: VarianceSortKey | "default",
  dir: VarianceSortDir
): InvoiceVarianceRow[] {
  if (key === "default") return sortVarianceRowsDefault(rows);
  const sign = dir === "desc" ? -1 : 1;
  const out = rows.slice();
  out.sort(function (a, b) {
    let cmp = 0;
    if (key === "name") cmp = cmpName(a, b);
    else if (key === "pct") {
      const aNull = a.pct == null;
      const bNull = b.pct == null;
      if (aNull !== bNull) return aNull ? 1 : -1;
      cmp = cmpNum(a.pct == null ? 0 : a.pct, b.pct == null ? 0 : b.pct);
    } else {
      cmp = cmpNum(Number(a[key]) || 0, Number(b[key]) || 0);
    }
    if (cmp) return cmp * sign;
    return cmpName(a, b);
  });
  return out;
}

export function formatVariancePct(pct: number | null | undefined) {
  if (pct == null || !Number.isFinite(Number(pct))) return "N/A";
  const n = Number(pct);
  return (n >= 0 ? "+" : "") + n.toFixed(1) + "%";
}

export function varianceToneClass(delta: number, pct: number | null) {
  if (delta < 0 || (pct != null && pct < 0)) return "text-red-400";
  if (delta > 0 || (pct != null && pct > 0)) return "text-green-400";
  return "text-m-text-muted";
}

export function invoiceVarianceLimit(by: VarianceBy) {
  return by === "customer" ? INVOICE_VARIANCE_CUSTOMER_LIMIT : INVOICE_VARIANCE_SALESMAN_LIMIT;
}
