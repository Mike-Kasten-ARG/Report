/**
 * Shared Returns card + drill measure builder.
 * Cards and "View raw data" totals must use these expressions so they cannot drift.
 * Never ALTER NTE_* tables.
 */

import { clampRate, num } from "./returnsQuery";

export const RETURNS_OVERVIEW_METRICS = [
  "returnSales",
  "returnRate",
  "returnLines",
  "returnQty",
  "returnGp",
  "grossSales",
] as const;

export type ReturnsOverviewMetric = (typeof RETURNS_OVERVIEW_METRICS)[number];

export type ReturnsLineSign = "return" | "gross";

export type ReturnsKpis = {
  returnLines: number;
  returnQty: number;
  returnSales: number;
  returnGp: number;
  grossSales: number;
  pctOfSales: number | null;
};

export type ReturnsMetricSpec = {
  metric: ReturnsOverviewMetric;
  sign: ReturnsLineSign;
  amountKey: keyof ReturnsKpis;
  amountLabel: string;
  amountFormat: "money" | "number" | "pct";
  salesColumnLabel: string;
  hideGp: boolean;
  title: string;
};

/** Nested REPLACE parse of QTY.SHP — never REGEXP_REPLACE. */
export const RETURNS_QTY_PARSE = `REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', '')`;
export const RETURNS_EXT_PARSE = `REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', '')`;
export const RETURNS_GP_NET_PARSE = `REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', '')`;
export const RETURNS_GP_FALLBACK_PARSE = `REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', '')`;

/** KPI aggregates over parsed line aliases qty / ext / gp. */
export const RETURNS_RETURN_LINES_AGG = `COUNT(*) FILTER (WHERE qty < 0`;
export const RETURNS_RETURN_SALES_AGG = `COALESCE(SUM(ABS(ext)) FILTER (WHERE qty < 0`;
export const RETURNS_RETURN_GP_AGG = `COALESCE(SUM(ABS(gp)) FILTER (WHERE qty < 0`;
export const RETURNS_RETURN_QTY_AGG = `COALESCE(SUM(ABS(qty)) FILTER (WHERE qty < 0`;
/** Positive shipped extended amount — not ABS, and not header mdse_amt. */
export const RETURNS_GROSS_SALES_AGG = `COALESCE(SUM(ext) FILTER (WHERE qty > 0`;

export const RETURNS_KPI_AGG_FRAGMENTS = [
  RETURNS_RETURN_LINES_AGG,
  RETURNS_RETURN_SALES_AGG,
  RETURNS_RETURN_GP_AGG,
  RETURNS_RETURN_QTY_AGG,
  RETURNS_GROSS_SALES_AGG,
];

export const RETURNS_PARSE_FRAGMENTS = [
  RETURNS_QTY_PARSE,
  RETURNS_EXT_PARSE,
  RETURNS_GP_NET_PARSE,
  RETURNS_GP_FALLBACK_PARSE,
];

const SPECS: Record<ReturnsOverviewMetric, Omit<ReturnsMetricSpec, "metric">> = {
  returnSales: {
    sign: "return",
    amountKey: "returnSales",
    amountLabel: "Return $",
    amountFormat: "money",
    salesColumnLabel: "Return $",
    hideGp: false,
    title: "Return $",
  },
  returnRate: {
    sign: "return",
    amountKey: "pctOfSales",
    amountLabel: "% of sales",
    amountFormat: "pct",
    salesColumnLabel: "Return $",
    hideGp: false,
    title: "Returns % of sales",
  },
  returnLines: {
    sign: "return",
    amountKey: "returnLines",
    amountLabel: "Return lines",
    amountFormat: "number",
    salesColumnLabel: "Return $",
    hideGp: false,
    title: "Return lines",
  },
  returnQty: {
    sign: "return",
    amountKey: "returnQty",
    amountLabel: "Return qty",
    amountFormat: "number",
    salesColumnLabel: "Return $",
    hideGp: false,
    title: "Return qty",
  },
  returnGp: {
    sign: "return",
    amountKey: "returnGp",
    amountLabel: "GP $",
    amountFormat: "money",
    salesColumnLabel: "Return $",
    hideGp: true,
    title: "Return GP $",
  },
  grossSales: {
    sign: "gross",
    amountKey: "grossSales",
    amountLabel: "Gross sales $",
    amountFormat: "money",
    salesColumnLabel: "Gross sales $",
    hideGp: true,
    title: "Gross sales $",
  },
};

export function normalizeReturnsMetric(raw: string | null | undefined): ReturnsOverviewMetric {
  const metric = String(raw || "").trim();
  for (let i = 0; i < RETURNS_OVERVIEW_METRICS.length; i++) {
    if (RETURNS_OVERVIEW_METRICS[i] === metric) return RETURNS_OVERVIEW_METRICS[i];
  }
  return "returnSales";
}

export function returnsMetricSpec(raw: string | null | undefined): ReturnsMetricSpec {
  const metric = normalizeReturnsMetric(raw);
  return Object.assign({ metric: metric }, SPECS[metric]);
}

export function emptyReturnsKpis(): ReturnsKpis {
  return {
    returnLines: 0,
    returnQty: 0,
    returnSales: 0,
    returnGp: 0,
    grossSales: 0,
    pctOfSales: null,
  };
}

export function kpisFromSqlRow(row: Record<string, unknown> | null | undefined): ReturnsKpis {
  if (!row) return emptyReturnsKpis();
  const returnSales = num(row.return_sales != null ? row.return_sales : row.returnSales);
  const grossSales = num(row.gross_sales != null ? row.gross_sales : row.grossSales);
  return {
    returnLines: num(row.return_lines != null ? row.return_lines : row.returnLines),
    returnQty: num(row.return_qty != null ? row.return_qty : row.returnQty),
    returnSales,
    returnGp: num(row.return_gp != null ? row.return_gp : row.returnGp),
    grossSales,
    pctOfSales: clampRate(returnSales, grossSales),
  };
}

/**
 * Card numbers from parsed invoice lines.
 * Returns/credits: qty < 0, dollars and GP as absolute values.
 * Gross sales: qty > 0, extended amount as signed (not ABS).
 * qty === 0 is neither.
 */
export function kpisFromLines(lines: Array<{ qty?: unknown; ext?: unknown; gp?: unknown }>): ReturnsKpis {
  const row = {
    return_lines: 0,
    return_qty: 0,
    return_sales: 0,
    return_gp: 0,
    gross_sales: 0,
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] || {};
    const qty = num(line.qty);
    const ext = num(line.ext);
    const gp = num(line.gp);
    if (qty < 0) {
      row.return_lines += 1;
      row.return_qty += Math.abs(qty);
      row.return_sales += Math.abs(ext);
      row.return_gp += Math.abs(gp);
    } else if (qty > 0) {
      row.gross_sales += ext;
    }
  }
  return kpisFromSqlRow(row);
}

export function lineMatchesMetricSign(qty: unknown, sign: ReturnsLineSign) {
  const n = num(qty);
  if (sign === "gross") return n > 0;
  return n < 0;
}

function hasFiniteTotal(value: unknown) {
  if (value == null || value === "") return false;
  return Number.isFinite(Number(value));
}

function sqlOrCamel(totals: Record<string, unknown>, snake: string, camel: string) {
  if (Object.prototype.hasOwnProperty.call(totals, camel) && totals[camel] != null) return totals[camel];
  if (Object.prototype.hasOwnProperty.call(totals, snake) && totals[snake] != null) return totals[snake];
  return totals[camel] != null ? totals[camel] : totals[snake];
}

/** Card total for a metric, or null when that SQL total was not loaded. */
export function cardTotalFromSqlTotals(
  totals: Record<string, unknown> | null | undefined,
  metricRaw: string | null | undefined
): number | null {
  if (!totals) return null;
  const spec = returnsMetricSpec(metricRaw);
  const returnSales = sqlOrCamel(totals, "return_sales", "returnSales");
  const returnGp = sqlOrCamel(totals, "return_gp", "returnGp");
  const returnLines = sqlOrCamel(totals, "return_lines", "returnLines");
  const returnQty = sqlOrCamel(totals, "return_qty", "returnQty");
  const grossSales = sqlOrCamel(totals, "gross_sales", "grossSales");
  if (spec.amountKey === "returnSales" && !hasFiniteTotal(returnSales)) return null;
  if (spec.amountKey === "returnGp" && !hasFiniteTotal(returnGp)) return null;
  if (spec.amountKey === "returnLines" && !hasFiniteTotal(returnLines)) return null;
  if (spec.amountKey === "returnQty" && !hasFiniteTotal(returnQty)) return null;
  if (spec.amountKey === "grossSales" && !hasFiniteTotal(grossSales)) return null;
  if (spec.amountKey === "pctOfSales" && (!hasFiniteTotal(returnSales) || !hasFiniteTotal(grossSales))) return null;
  const kpis = kpisFromSqlRow({
    return_sales: returnSales,
    return_gp: returnGp,
    return_lines: returnLines,
    return_qty: returnQty,
    gross_sales: grossSales,
  });
  const value = kpis[spec.amountKey];
  return value == null ? null : value;
}

export function drillTotalForMetric(kpis: ReturnsKpis, metricRaw: string | null | undefined) {
  const spec = returnsMetricSpec(metricRaw);
  const value = kpis[spec.amountKey];
  return value == null ? null : value;
}

function csvLower(raw: unknown) {
  const out: string[] = [];
  const parts = String(raw == null ? "" : raw).split(",");
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i].trim().toLowerCase();
    if (t) out.push(t);
  }
  return out;
}

function textOf(value: unknown, fallback = "") {
  const t = String(value == null ? "" : value).trim();
  return t || fallback;
}

function isoDayOf(value: unknown) {
  const t = String(value == null ? "" : value).trim();
  if (!t) return "";
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(t)) return t.slice(0, 10);
  return t;
}

export type ReturnsScope = {
  startDate?: string | null;
  endDate?: string | null;
  salesman?: string | null;
  branch?: string | null;
  productLine?: string | null;
  priceGroup?: string | null;
  customer?: string | null;
  product?: string | null;
  companyTag?: string | null;
};

export type ReturnsScopeLine = {
  date?: unknown;
  qty?: unknown;
  ext?: unknown;
  gp?: unknown;
  salesman?: unknown;
  branch?: unknown;
  productLine?: unknown;
  priceGroup?: unknown;
  customer?: unknown;
  custNum?: unknown;
  product?: unknown;
  prod?: unknown;
  companyTag?: unknown;
  tenant_id?: unknown;
};

/**
 * Same tenant / salesman / branch / product-line / price-group / customer /
 * product / inv_date window as the overview cards. SP freight lines stay out.
 */
export function applyReturnsScope(lines: ReturnsScopeLine[], q: ReturnsScope) {
  const start = String(q && q.startDate ? q.startDate : "");
  const end = String(q && q.endDate ? q.endDate : "");
  const salesmen = csvLower(q && q.salesman);
  const branch = q && q.branch ? String(q.branch) : "";
  const productLines = csvLower(q && q.productLine);
  const priceGroups = csvLower(q && q.priceGroup);
  const customer = q && q.customer ? String(q.customer).trim().toLowerCase() : "";
  const product = q && q.product ? String(q.product).trim().toLowerCase() : "";
  const companyTag = q && q.companyTag ? String(q.companyTag).trim() : "";
  const out: ReturnsScopeLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sku = textOf(line.product != null ? line.product : line.prod, "Unknown");
    if (sku === "SP") continue;
    const day = isoDayOf(line.date);
    if (!day) continue;
    if (start && day < start) continue;
    if (end && day > end) continue;
    if (salesmen.length) {
      const sm = textOf(line.salesman).toLowerCase();
      if (salesmen.indexOf(sm) < 0) continue;
    }
    if (branch && textOf(line.branch, "Unknown") !== branch) continue;
    if (productLines.length) {
      const pl = textOf(line.productLine, "Unknown").toLowerCase();
      if (productLines.indexOf(pl) < 0) continue;
    }
    if (priceGroups.length) {
      const pg = textOf(line.priceGroup, "Unknown").toLowerCase();
      if (priceGroups.indexOf(pg) < 0) continue;
    }
    if (customer) {
      const custNum = textOf(line.custNum).toLowerCase();
      const custNm = textOf(line.customer, "Unknown").toLowerCase();
      if (custNum !== customer && custNm !== customer) continue;
    }
    if (product && sku.toLowerCase() !== product) continue;
    if (companyTag) {
      const tag = textOf(line.companyTag != null ? line.companyTag : line.tenant_id);
      if (tag !== companyTag) continue;
    }
    out.push(line);
  }
  return out;
}
