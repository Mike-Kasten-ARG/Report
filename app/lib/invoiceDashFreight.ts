/**
 * Invoice Dash freight pack — under-recovered freight eating GP.
 * Header-only nte_invoice_h (frt / freight_cost / mdse_amt / inv_net_gp_dollar).
 * Do not ALTER NTE_*. Windows reuse invoiceDashVariance (MoM / YoY).
 */
import {
  invoiceDashWindows,
  parseVarianceCompare,
  type InvoiceVarianceWindows,
  type VarianceCompare,
} from "./invoiceDashVariance";

export type FreightView = "eaters" | "customers" | "house";
export type FreightCompare = VarianceCompare;

export const FREIGHT_EATER_LIMIT = 80;
export const FREIGHT_CUSTOMER_LIMIT = 80;
export const FREIGHT_SHIPVIA_LIMIT = 40;

/** Same Inform text-money parse as /api/invoice/margin and /api/invoice/variance. */
export const INVOICE_MONEY_PARSE_SQL = "NULLIF(REPLACE(REPLACE(TRIM(";

export type FreightSlice = {
  freightBilled: number;
  freightCost: number;
  underRecovery: number;
  freightGp: number;
  freightGpPts: number;
  underRecoveryPts: number;
  sales: number;
  gp: number;
  invoices: number;
  invoicesWithCost: number;
};

export type FreightHouse = {
  current: FreightSlice;
  prior: FreightSlice;
  delta: FreightSlice;
};

export type FreightEaterRow = {
  invoice: string;
  invDate: string;
  cust: string;
  name: string;
  salesman: string;
  shipVia: string;
  freightBilled: number;
  freightCost: number;
  damage: number;
  gp: number;
  sales: number;
  tenant?: string;
  tenantTag?: string;
};

export type FreightCustomerRow = {
  cust: string;
  name: string;
  invoices: number;
  freightBilled: number;
  freightCost: number;
  damage: number;
  gp: number;
  sales: number;
};

export type FreightShipViaRow = {
  shipVia: string;
  invoices: number;
  freightBilled: number;
  freightCost: number;
  damage: number;
  gp: number;
  sales: number;
};

export function parseFreightView(raw: string | null | undefined): FreightView {
  const value = String(raw || "")
    .trim()
    .toLowerCase();
  if (value === "customers" || value === "customer") return "customers";
  if (value === "house" || value === "gp" || value === "overall") return "house";
  return "eaters";
}

export function parseFreightCompare(raw: string | null | undefined): FreightCompare {
  return parseVarianceCompare(raw);
}

export function freightDashWindows(
  compare: FreightCompare,
  year: number | null,
  month: number | null,
  now = new Date()
): InvoiceVarianceWindows {
  return invoiceDashWindows(compare, year, month, now);
}

export function roundMoney(n: number) {
  return Math.round(n * 100) / 100;
}

export function moneyPct(num: number, den: number) {
  if (!den) return 0;
  return Math.round((num / den) * 10000) / 100;
}

/** Under-recovered freight eating GP. Blank/0 cost never invents damage. */
export function freightDamage(cost: number, billed: number) {
  return Math.max(0, roundMoney(cost - billed));
}

/** Net freight contribution to GP (billed − cost). Can be negative. */
export function freightGp(billed: number, cost: number) {
  return roundMoney(billed - cost);
}

export function emptyFreightSlice(): FreightSlice {
  return {
    freightBilled: 0,
    freightCost: 0,
    underRecovery: 0,
    freightGp: 0,
    freightGpPts: 0,
    underRecoveryPts: 0,
    sales: 0,
    gp: 0,
    invoices: 0,
    invoicesWithCost: 0,
  };
}

export function shapeFreightSlice(input: {
  freightBilled?: unknown;
  freightCost?: unknown;
  underRecovery?: unknown;
  sales?: unknown;
  gp?: unknown;
  invoices?: unknown;
  invoicesWithCost?: unknown;
}): FreightSlice {
  const freightBilled = Number(input.freightBilled) || 0;
  const freightCost = Number(input.freightCost) || 0;
  const underRecovery =
    input.underRecovery == null ? freightDamage(freightCost, freightBilled) : Number(input.underRecovery) || 0;
  const sales = Number(input.sales) || 0;
  const gp = Number(input.gp) || 0;
  const net = freightGp(freightBilled, freightCost);
  return {
    freightBilled: roundMoney(freightBilled),
    freightCost: roundMoney(freightCost),
    underRecovery: roundMoney(underRecovery),
    freightGp: net,
    freightGpPts: moneyPct(net, sales),
    underRecoveryPts: moneyPct(underRecovery, sales),
    sales: roundMoney(sales),
    gp: roundMoney(gp),
    invoices: Number(input.invoices) || 0,
    invoicesWithCost: Number(input.invoicesWithCost) || 0,
  };
}

export function shapeFreightHouse(currentRaw: Record<string, unknown>, priorRaw: Record<string, unknown>): FreightHouse {
  const current = shapeFreightSlice(currentRaw);
  const prior = shapeFreightSlice(priorRaw);
  return {
    current: current,
    prior: prior,
    delta: {
      freightBilled: roundMoney(current.freightBilled - prior.freightBilled),
      freightCost: roundMoney(current.freightCost - prior.freightCost),
      underRecovery: roundMoney(current.underRecovery - prior.underRecovery),
      freightGp: roundMoney(current.freightGp - prior.freightGp),
      freightGpPts: Math.round((current.freightGpPts - prior.freightGpPts) * 100) / 100,
      underRecoveryPts: Math.round((current.underRecoveryPts - prior.underRecoveryPts) * 100) / 100,
      sales: roundMoney(current.sales - prior.sales),
      gp: roundMoney(current.gp - prior.gp),
      invoices: current.invoices - prior.invoices,
      invoicesWithCost: current.invoicesWithCost - prior.invoicesWithCost,
    },
  };
}

export function shapeFreightEater(row: Record<string, unknown>): FreightEaterRow | null {
  const invoice = String(row.invoice || row.invoice_num || "").trim();
  if (!invoice) return null;
  const billed = Number(row.freight_billed ?? row.freightBilled) || 0;
  const cost = Number(row.freight_cost ?? row.freightCost) || 0;
  const damage = row.damage == null ? freightDamage(cost, billed) : Number(row.damage) || 0;
  if (damage <= 0) return null;
  const cust = String(row.cust || row.cust_num || "").trim() || "Unknown";
  return {
    invoice: invoice,
    invDate: String(row.inv_date || row.invDate || "").slice(0, 10),
    cust: cust,
    name: String(row.name || row.cust_nm || cust).trim() || cust,
    salesman: String(row.salesman || "").trim() || "Unknown",
    shipVia: String(row.ship_via || row.shipVia || "").trim() || "Unknown",
    freightBilled: roundMoney(billed),
    freightCost: roundMoney(cost),
    damage: roundMoney(damage),
    gp: roundMoney(Number(row.gp) || 0),
    sales: roundMoney(Number(row.sales) || 0),
  };
}

export function shapeFreightCustomer(row: Record<string, unknown>): FreightCustomerRow | null {
  const cust = String(row.cust || row.cust_num || row.id || "").trim();
  if (!cust) return null;
  const billed = Number(row.freight_billed ?? row.freightBilled) || 0;
  const cost = Number(row.freight_cost ?? row.freightCost) || 0;
  const damage = row.damage == null ? freightDamage(cost, billed) : Number(row.damage) || 0;
  if (damage <= 0) return null;
  return {
    cust: cust,
    name: String(row.name || cust).trim() || cust,
    invoices: Number(row.invoices) || 0,
    freightBilled: roundMoney(billed),
    freightCost: roundMoney(cost),
    damage: roundMoney(damage),
    gp: roundMoney(Number(row.gp) || 0),
    sales: roundMoney(Number(row.sales) || 0),
  };
}

export function shapeFreightShipVia(row: Record<string, unknown>): FreightShipViaRow | null {
  const shipVia = String(row.ship_via || row.shipVia || "").trim() || "Unknown";
  const billed = Number(row.freight_billed ?? row.freightBilled) || 0;
  const cost = Number(row.freight_cost ?? row.freightCost) || 0;
  const damage = row.damage == null ? freightDamage(cost, billed) : Number(row.damage) || 0;
  if (damage <= 0) return null;
  return {
    shipVia: shipVia,
    invoices: Number(row.invoices) || 0,
    freightBilled: roundMoney(billed),
    freightCost: roundMoney(cost),
    damage: roundMoney(damage),
    gp: roundMoney(Number(row.gp) || 0),
    sales: roundMoney(Number(row.sales) || 0),
  };
}

function byDamageDesc<T extends { damage: number; name?: string; invoice?: string; shipVia?: string }>(a: T, b: T) {
  if (b.damage !== a.damage) return b.damage - a.damage;
  const aName = String(a.name || a.invoice || a.shipVia || "");
  const bName = String(b.name || b.invoice || b.shipVia || "");
  return aName.localeCompare(bName, undefined, { sensitivity: "base" });
}

export function rankFreightEaters(rows: FreightEaterRow[]): FreightEaterRow[] {
  return rows.slice().sort(byDamageDesc);
}

export function rankFreightCustomers(rows: FreightCustomerRow[]): FreightCustomerRow[] {
  return rows.slice().sort(byDamageDesc);
}

export function rankFreightShipVia(rows: FreightShipViaRow[]): FreightShipViaRow[] {
  return rows.slice().sort(byDamageDesc);
}

export function shapeFreightEaters(raw: unknown[]): FreightEaterRow[] {
  const out: FreightEaterRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i] && typeof raw[i] === "object" ? shapeFreightEater(raw[i] as Record<string, unknown>) : null;
    if (row) out.push(row);
  }
  return rankFreightEaters(out);
}

export function shapeFreightCustomers(raw: unknown[]): FreightCustomerRow[] {
  const out: FreightCustomerRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i] && typeof raw[i] === "object" ? shapeFreightCustomer(raw[i] as Record<string, unknown>) : null;
    if (row) out.push(row);
  }
  return rankFreightCustomers(out);
}

export function shapeFreightShipVias(raw: unknown[]): FreightShipViaRow[] {
  const out: FreightShipViaRow[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i] && typeof raw[i] === "object" ? shapeFreightShipVia(raw[i] as Record<string, unknown>) : null;
    if (row) out.push(row);
  }
  return rankFreightShipVia(out);
}
