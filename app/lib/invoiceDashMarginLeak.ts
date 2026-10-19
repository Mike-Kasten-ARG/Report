/**
 * Invoice Dash margin leak — dollars lost to freight / discount / cost.
 * Sibling to the freight pack. Header-only nte_invoice_h SELECT (no NTE_* ALTER).
 * Windows reuse invoiceDashVariance (MoM / YoY). Do not rewrite shared dash SQL.
 *
 * Verified on NTE samples (DATA WAREHOUSE, 2026 YTD):
 * - gp_dollar = mdse_amt − inv_net_cost
 * - inv_amount = mdse_amt + frt + tax_amt + misc_chg (no leftover disc$)
 * - UNIT.PR is Inform C-price (~100× NET.PRICE), not a list discount
 * - LINE.EXT = QTY.SHP × NET.PRICE (no line giveaway)
 * - Discount is header misc credit only: GREATEST(0, −misc_chg)
 */
import {
  invoiceDashWindows,
  parseVarianceCompare,
  type InvoiceVarianceWindows,
  type VarianceCompare,
} from "./invoiceDashVariance";
import { moneyPct, roundMoney } from "./invoiceDashFreight";

export type MarginLeakView = "invoices" | "customers" | "house";
export type MarginLeakCompare = VarianceCompare;

export const MARGIN_LEAK_INVOICE_LIMIT = 80;
export const MARGIN_LEAK_CUSTOMER_LIMIT = 80;

export const MARGIN_LEAK_FORMULAS = {
  freight:
    "GREATEST(0, freight_cost − frt). Blank freight cost → $0 — do not invent under-recovery.",
  discount:
    "GREATEST(0, −misc_chg). Header misc credit / giveaway. NTE has no disc$ column. UNIT.PR is Inform C-price (~100× net), not a discount vs NET.PRICE.",
  cost: "GREATEST(0, mdse_amt × house GP% − gp_dollar). House GP% is this window’s SUM(gp_dollar) ÷ SUM(mdse_amt). gp_dollar is merchandise GP (mdse − inv_net_cost).",
  total: "Freight leak + discount / misc + cost shortfall.",
};

export type MarginLeakSlice = {
  freightLeak: number;
  discountLeak: number;
  costLeak: number;
  totalDamage: number;
  sales: number;
  cost: number;
  gp: number;
  gpPct: number;
  houseGpPct: number;
  invoices: number;
  invoicesWithLeak: number;
};

export type MarginLeakHouse = {
  current: MarginLeakSlice;
  prior: MarginLeakSlice;
  delta: MarginLeakSlice;
};

export type MarginLeakInvoiceRow = {
  invoice: string;
  invDate: string;
  cust: string;
  name: string;
  salesman: string;
  freightLeak: number;
  discountLeak: number;
  costLeak: number;
  totalDamage: number;
  sales: number;
  cost: number;
  gp: number;
  gpPct: number;
  tenant?: string;
  tenantTag?: string;
};

export type MarginLeakCustomerRow = {
  cust: string;
  name: string;
  invoices: number;
  freightLeak: number;
  discountLeak: number;
  costLeak: number;
  totalDamage: number;
  sales: number;
  cost: number;
  gp: number;
  gpPct: number;
};

export function parseMarginLeakView(raw: string | null | undefined): MarginLeakView {
  const value = String(raw || "")
    .trim()
    .toLowerCase();
  if (value === "customers" || value === "customer") return "customers";
  if (value === "house" || value === "overall") return "house";
  return "invoices";
}

export function parseMarginLeakCompare(raw: string | null | undefined): MarginLeakCompare {
  return parseVarianceCompare(raw);
}

export function marginLeakDashWindows(
  compare: MarginLeakCompare,
  year: number | null,
  month: number | null,
  now = new Date()
): InvoiceVarianceWindows {
  return invoiceDashWindows(compare, year, month, now);
}

/** Same freight under-recovery as #251. Blank/0 cost never invents damage. */
export function freightLeak(cost: number, billed: number) {
  return Math.max(0, roundMoney(cost - billed));
}

/** Header misc credit / giveaway. Positive misc is a charge, not a leak. */
export function discountLeak(miscChg: number) {
  return Math.max(0, roundMoney(-miscChg));
}

/** Weighted house merchandise GP ratio (0–1). */
export function houseGpRatio(gp: number, sales: number) {
  if (!sales) return 0;
  return gp / sales;
}

/** GP$ shortfall vs house merchandise GP% for the same window. */
export function costLeak(mdse: number, gp: number, houseRatio: number) {
  return Math.max(0, roundMoney(mdse * houseRatio - gp));
}

export function totalDamage(freight: number, discount: number, cost: number) {
  return roundMoney(freight + discount + cost);
}

export function emptyMarginLeakSlice(): MarginLeakSlice {
  return {
    freightLeak: 0,
    discountLeak: 0,
    costLeak: 0,
    totalDamage: 0,
    sales: 0,
    cost: 0,
    gp: 0,
    gpPct: 0,
    houseGpPct: 0,
    invoices: 0,
    invoicesWithLeak: 0,
  };
}

export function shapeMarginLeakSlice(input: {
  freightLeak?: unknown;
  discountLeak?: unknown;
  costLeak?: unknown;
  totalDamage?: unknown;
  sales?: unknown;
  cost?: unknown;
  gp?: unknown;
  houseGpPct?: unknown;
  invoices?: unknown;
  invoicesWithLeak?: unknown;
}): MarginLeakSlice {
  const freight = Number(input.freightLeak) || 0;
  const discount = Number(input.discountLeak) || 0;
  const costShort = Number(input.costLeak) || 0;
  const sales = Number(input.sales) || 0;
  const cost = Number(input.cost) || 0;
  const gp = Number(input.gp) || 0;
  const houseGpPct =
    input.houseGpPct == null ? moneyPct(gp, sales) : Number(input.houseGpPct) || 0;
  const total =
    input.totalDamage == null ? totalDamage(freight, discount, costShort) : Number(input.totalDamage) || 0;
  return {
    freightLeak: roundMoney(freight),
    discountLeak: roundMoney(discount),
    costLeak: roundMoney(costShort),
    totalDamage: roundMoney(total),
    sales: roundMoney(sales),
    cost: roundMoney(cost),
    gp: roundMoney(gp),
    gpPct: moneyPct(gp, sales),
    houseGpPct: Math.round(houseGpPct * 100) / 100,
    invoices: Number(input.invoices) || 0,
    invoicesWithLeak: Number(input.invoicesWithLeak) || 0,
  };
}

export function shapeMarginLeakHouse(
  currentRaw: Record<string, unknown>,
  priorRaw: Record<string, unknown>
): MarginLeakHouse {
  const current = shapeMarginLeakSlice(currentRaw);
  const prior = shapeMarginLeakSlice(priorRaw);
  return {
    current: current,
    prior: prior,
    delta: {
      freightLeak: roundMoney(current.freightLeak - prior.freightLeak),
      discountLeak: roundMoney(current.discountLeak - prior.discountLeak),
      costLeak: roundMoney(current.costLeak - prior.costLeak),
      totalDamage: roundMoney(current.totalDamage - prior.totalDamage),
      sales: roundMoney(current.sales - prior.sales),
      cost: roundMoney(current.cost - prior.cost),
      gp: roundMoney(current.gp - prior.gp),
      gpPct: Math.round((current.gpPct - prior.gpPct) * 100) / 100,
      houseGpPct: Math.round((current.houseGpPct - prior.houseGpPct) * 100) / 100,
      invoices: current.invoices - prior.invoices,
      invoicesWithLeak: current.invoicesWithLeak - prior.invoicesWithLeak,
    },
  };
}

export function shapeMarginLeakInvoice(row: Record<string, unknown>): MarginLeakInvoiceRow | null {
  const invoice = String(row.invoice || row.invoice_num || "").trim();
  if (!invoice) return null;
  const freight = Number(row.freight_leak ?? row.freightLeak) || 0;
  const discount = Number(row.discount_leak ?? row.discountLeak) || 0;
  const costShort = Number(row.cost_leak ?? row.costLeak) || 0;
  const total =
    row.total_damage == null && row.totalDamage == null
      ? totalDamage(freight, discount, costShort)
      : Number(row.total_damage ?? row.totalDamage) || 0;
  if (total <= 0) return null;
  const cust = String(row.cust || row.cust_num || "").trim() || "Unknown";
  const sales = Number(row.sales || row.mdse || row.mdse_amt) || 0;
  const gp = Number(row.gp) || 0;
  return {
    invoice: invoice,
    invDate: String(row.inv_date || row.invDate || "").slice(0, 10),
    cust: cust,
    name: String(row.name || row.cust_nm || cust).trim() || cust,
    salesman: String(row.salesman || "").trim() || "Unknown",
    freightLeak: roundMoney(freight),
    discountLeak: roundMoney(discount),
    costLeak: roundMoney(costShort),
    totalDamage: roundMoney(total),
    sales: roundMoney(sales),
    cost: roundMoney(Number(row.cost || row.inv_net_cost) || 0),
    gp: roundMoney(gp),
    gpPct: moneyPct(gp, sales),
  };
}

export function shapeMarginLeakCustomer(row: Record<string, unknown>): MarginLeakCustomerRow | null {
  const cust = String(row.cust || row.cust_num || row.id || "").trim();
  if (!cust) return null;
  const freight = Number(row.freight_leak ?? row.freightLeak) || 0;
  const discount = Number(row.discount_leak ?? row.discountLeak) || 0;
  const costShort = Number(row.cost_leak ?? row.costLeak) || 0;
  const total =
    row.total_damage == null && row.totalDamage == null
      ? totalDamage(freight, discount, costShort)
      : Number(row.total_damage ?? row.totalDamage) || 0;
  if (total <= 0) return null;
  const sales = Number(row.sales) || 0;
  const gp = Number(row.gp) || 0;
  return {
    cust: cust,
    name: String(row.name || cust).trim() || cust,
    invoices: Number(row.invoices) || 0,
    freightLeak: roundMoney(freight),
    discountLeak: roundMoney(discount),
    costLeak: roundMoney(costShort),
    totalDamage: roundMoney(total),
    sales: roundMoney(sales),
    cost: roundMoney(Number(row.cost) || 0),
    gp: roundMoney(gp),
    gpPct: moneyPct(gp, sales),
  };
}

function byDamageDesc<T extends { totalDamage: number; name?: string; invoice?: string }>(a: T, b: T) {
  if (b.totalDamage !== a.totalDamage) return b.totalDamage - a.totalDamage;
  const aName = String(a.name || a.invoice || "");
  const bName = String(b.name || b.invoice || "");
  return aName.localeCompare(bName, undefined, { sensitivity: "base" });
}

export function rankMarginLeakInvoices(rows: MarginLeakInvoiceRow[]): MarginLeakInvoiceRow[] {
  return rows.slice().sort(byDamageDesc);
}

export function rankMarginLeakCustomers(rows: MarginLeakCustomerRow[]): MarginLeakCustomerRow[] {
  return rows.slice().sort(byDamageDesc);
}

export function shapeMarginLeakInvoices(raw: unknown[]): MarginLeakInvoiceRow[] {
  const out: MarginLeakInvoiceRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row =
      raw[i] && typeof raw[i] === "object" ? shapeMarginLeakInvoice(raw[i] as Record<string, unknown>) : null;
    if (row) out.push(row);
  }
  return rankMarginLeakInvoices(out);
}

export function shapeMarginLeakCustomers(raw: unknown[]): MarginLeakCustomerRow[] {
  const out: MarginLeakCustomerRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row =
      raw[i] && typeof raw[i] === "object" ? shapeMarginLeakCustomer(raw[i] as Record<string, unknown>) : null;
    if (row) out.push(row);
  }
  return rankMarginLeakCustomers(out);
}
