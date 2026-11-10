/**
 * Customer-level YTD vs prior-year YTD variance math + row shaping.
 *
 * Namespace lock (Coder 2 owns Invoice Dash rollup MoM/YoY):
 *   Keep this under Mike's 360 / CRM Account only.
 *   Do not move to app/lib/invoice* or /api/invoice/variance.
 */

import { ytdLytdWindow } from "../years";

export const CUSTOMER_360_VARIANCE_API_PREFIX = "/api/mikes-360/customers";
export const CRM_ACCOUNT_VARIANCE_API_SUFFIX = "/variance";

export type CustomerVarianceDirection = "up" | "down" | "flat";
export type CustomerVarianceTone = "all" | "down" | "up";
export type CustomerVarianceSortKey = "label" | "sku" | "productLine" | "ytd" | "lytd" | "delta" | "pct";

export type CustomerVariancePeriod = {
  vsLabel: string;
  currentKind: "YTD" | "MTD";
  currentLabel: string;
  priorLabel: string;
  ytdStart: string;
  ytdEnd: string;
  lytdStart: string;
  lytdEnd: string;
  compareYear: number;
  priorYear: number;
};

export type CustomerVarianceRow = {
  key: string;
  label: string;
  sku: string;
  description: string;
  productLine: string;
  ytd: number;
  lytd: number;
  delta: number;
  pct: number | null;
  direction: CustomerVarianceDirection;
};

export type CustomerVarianceTotal = {
  ytd: number;
  lytd: number;
  delta: number;
  pct: number | null;
  direction: CustomerVarianceDirection;
  invoices: number;
  products: number;
  productLines: number;
};

/** Header merchandise versus the product-line rollup for the same dates. */
export type CustomerVarianceCoverage = {
  headerYtd: number;
  headerLytd: number;
  headerInvoices: number;
  lineYtd: number;
  lineLytd: number;
  lineInvoices: number;
  excludedYtd: number;
  excludedLytd: number;
  excludedInvoices: number;
  productLine: string;
  priceGroup: string;
  skuRows: number;
  skuShown: number;
  skuDown: number;
  skuUp: number;
  omittedYtd: number;
  omittedLytd: number;
  skuListYtd: number;
  skuListShort: boolean;
};

export type CustomerVariancePayload = {
  customer: string;
  customerName: string;
  source: "invoice-line-ext";
  period: CustomerVariancePeriod;
  customerTotal: CustomerVarianceTotal;
  /** All-tab SKUs, capped at `productLimit` (absolute delta, largest first). */
  products: CustomerVarianceRow[];
  /** Down-tab SKUs, capped independently at `productLimit`. */
  downProducts?: CustomerVarianceRow[];
  /** Up-tab SKUs, capped independently at `productLimit`. */
  upProducts?: CustomerVarianceRow[];
  productLines: CustomerVarianceRow[];
  coverage: CustomerVarianceCoverage;
};

export type RawCustomerVarianceProduct = {
  product?: string | null;
  description?: string | null;
  productLine?: string | null;
  ytd?: unknown;
  lytd?: unknown;
};

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function asNumber(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function asText(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function prettyDate(iso: string) {
  const parts = String(iso || "").split("-");
  if (parts.length < 3) return iso;
  const year = parts[0];
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (!year || !month || !day || month < 1 || month > 12) return iso;
  return MONTH_SHORT[month - 1] + " " + day + ", " + year;
}

export function varianceDelta(current: unknown, prior: unknown) {
  return asNumber(current) - asNumber(prior);
}

/** Percent change vs prior. Null when prior is 0 (same rule as customer scorecard). */
export function variancePct(current: unknown, prior: unknown): number | null {
  const lytd = asNumber(prior);
  if (lytd === 0) return null;
  return Math.round(((asNumber(current) - lytd) / lytd) * 1000) / 10;
}

export function varianceDirection(delta: unknown): CustomerVarianceDirection {
  const n = asNumber(delta);
  if (n < -0.005) return "down";
  if (n > 0.005) return "up";
  return "flat";
}

export function customerVariancePeriod(
  year: number | null,
  month: number | null,
  now?: Date
): CustomerVariancePeriod {
  const window = ytdLytdWindow(year, month, now || new Date());
  const currentKind: "YTD" | "MTD" = window.vsLabel === "LMTD" ? "MTD" : "YTD";
  return {
    vsLabel: window.vsLabel || "LYTD",
    currentKind: currentKind,
    currentLabel: currentKind + " " + prettyDate(window.ytdStart) + " – " + prettyDate(window.ytdEnd),
    priorLabel:
      "Prior-year " + currentKind + " " + prettyDate(window.lytdStart) + " – " + prettyDate(window.lytdEnd),
    ytdStart: window.ytdStart,
    ytdEnd: window.ytdEnd,
    lytdStart: window.lytdStart,
    lytdEnd: window.lytdEnd,
    compareYear: window.compareYear,
    priorYear: window.priorYear,
  };
}

export function shapeVarianceRow(opts: {
  key: string;
  label: string;
  sku?: string;
  description?: string;
  productLine?: string;
  ytd: unknown;
  lytd: unknown;
}): CustomerVarianceRow {
  const ytd = asNumber(opts.ytd);
  const lytd = asNumber(opts.lytd);
  const delta = varianceDelta(ytd, lytd);
  return {
    key: opts.key,
    label: opts.label,
    sku: opts.sku || "",
    description: opts.description || "",
    productLine: opts.productLine || "",
    ytd: ytd,
    lytd: lytd,
    delta: delta,
    pct: variancePct(ytd, lytd),
    direction: varianceDirection(delta),
  };
}

export function defaultVarianceSort(a: CustomerVarianceRow, b: CustomerVarianceRow) {
  if (a.delta !== b.delta) return a.delta - b.delta;
  const ap = a.pct == null ? 0 : a.pct;
  const bp = b.pct == null ? 0 : b.pct;
  if (ap !== bp) return ap - bp;
  return b.lytd - a.lytd;
}

function varianceRowTiebreak(a: CustomerVarianceRow, b: CustomerVarianceRow) {
  const skuCmp = String(a.sku || a.key || "").localeCompare(String(b.sku || b.key || ""), "en");
  if (skuCmp !== 0) return skuCmp;
  return String(a.key || "").localeCompare(String(b.key || ""), "en");
}

/** All-tab order: largest |$ variance| first, then SKU/key. */
export function compareVarianceRowsByAbsDelta(a: CustomerVarianceRow, b: CustomerVarianceRow) {
  const absA = Math.abs(asNumber(a.delta));
  const absB = Math.abs(asNumber(b.delta));
  if (absA !== absB) return absB - absA;
  return varianceRowTiebreak(a, b);
}

export function sortVarianceRowsByAbsDelta(rows: CustomerVarianceRow[]) {
  return rows.slice().sort(compareVarianceRowsByAbsDelta);
}

export function formatVarianceCount(n: unknown) {
  const v = Math.max(0, Math.round(asNumber(n)));
  return v.toLocaleString("en-US");
}

/** Chip text: "All (400 of 1,418)" when capped, "All (12)" when not. */
export function varianceTabChipLabel(tone: CustomerVarianceTone, shown: number, total?: number) {
  const name = tone === "down" ? "Down" : tone === "up" ? "Up" : "All";
  const shownN = Math.max(0, Math.round(asNumber(shown)));
  const shownText = formatVarianceCount(shownN);
  const totalN = total == null ? shownN : Math.max(0, Math.round(asNumber(total)));
  if (!Number.isFinite(totalN) || totalN <= shownN) return name + " (" + shownText + ")";
  return name + " (" + shownText + " of " + formatVarianceCount(totalN) + ")";
}

export function sortVarianceRows(
  rows: CustomerVarianceRow[],
  key?: CustomerVarianceSortKey | null,
  dir?: "asc" | "desc"
) {
  const list = rows.slice();
  if (!key) {
    list.sort(defaultVarianceSort);
    return list;
  }
  const sign = dir === "asc" ? 1 : -1;
  list.sort(function (a, b) {
    const va = a[key];
    const vb = b[key];
    if (va == null && vb == null) return defaultVarianceSort(a, b);
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "number" && typeof vb === "number") {
      if (va === vb) return defaultVarianceSort(a, b);
      return (va - vb) * sign;
    }
    const cmp = String(va).localeCompare(String(vb));
    if (cmp !== 0) return cmp * sign;
    return defaultVarianceSort(a, b);
  });
  return list;
}

export function varianceListTitle(kind: "product" | "line", tone: CustomerVarianceTone) {
  const noun = kind === "product" ? "Products" : "Product lines";
  if (tone === "up") return noun + " they are up on";
  if (tone === "down") return noun + " they are down on";
  return noun;
}

export function varianceListFootnote(tone: CustomerVarianceTone, columnSorted: boolean) {
  if (columnSorted) return "Sorted by the column you picked · click headers to change";
  if (tone === "up") return "Top ups first · click headers to sort";
  if (tone === "down") return "Top downs first · click headers to sort";
  return "Biggest $ change first · click headers to sort";
}

/** Light uses --alert-critical / --alert-ok (AA). Dark tokens match red-400 / green-400. */
export function customerVarianceToneClass(direction: CustomerVarianceDirection) {
  if (direction === "down") return "text-alert-critical";
  if (direction === "up") return "text-alert-ok";
  return "text-m-text-muted";
}

export const VARIANCE_OVERFLOW_HINT = "Scroll sideways for more columns";

export function tableOverflowsHorizontally(el: { scrollWidth: number; clientWidth: number } | null | undefined) {
  if (!el) return false;
  return el.scrollWidth > el.clientWidth + 1;
}

export function varianceRowsForView(
  rows: CustomerVarianceRow[],
  tone: CustomerVarianceTone,
  sortKey?: CustomerVarianceSortKey | null,
  sortDir?: "asc" | "desc"
) {
  const scoped = filterVarianceRows(rows, tone);
  if (!sortKey && tone === "up") return sortVarianceRows(scoped, "delta", "desc");
  if (!sortKey && tone === "all") return sortVarianceRowsByAbsDelta(scoped);
  return sortVarianceRows(scoped, sortKey, sortDir);
}

export function filterVarianceRows(rows: CustomerVarianceRow[], tone: CustomerVarianceTone) {
  if (tone === "down") {
    return rows.filter(function (row) {
      return row.direction === "down";
    });
  }
  if (tone === "up") {
    return rows.filter(function (row) {
      return row.direction === "up";
    });
  }
  return rows;
}

/**
 * Cap All at `limit` after sorting by |delta| descending (SKU/key tiebreak).
 * Cap Down and Up independently at the same limit so growth SKUs stay on the Up tab.
 * Header / coverage counts stay on the uncapped set; `all` is what the All tab renders.
 */
export function capVarianceRowsByDirection(rows: CustomerVarianceRow[], limit: number) {
  const cap = Math.floor(Number(limit));
  const downs: CustomerVarianceRow[] = [];
  const ups: CustomerVarianceRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const direction = rows[i].direction;
    if (direction === "down") downs.push(rows[i]);
    else if (direction === "up") ups.push(rows[i]);
  }
  const skuDown = downs.length;
  const skuUp = ups.length;
  const empty = {
    all: [] as CustomerVarianceRow[],
    down: [] as CustomerVarianceRow[],
    up: [] as CustomerVarianceRow[],
    skuDown: 0,
    skuUp: 0,
  };
  if (!rows.length) return empty;
  const uncut = !Number.isFinite(cap) || cap < 0 || rows.length <= cap;
  const allSorted = sortVarianceRowsByAbsDelta(rows);
  const all = uncut ? allSorted : allSorted.slice(0, cap);
  const down = uncut || downs.length <= cap ? downs.slice() : sortVarianceRows(downs).slice(0, cap);
  const up = uncut || ups.length <= cap ? ups.slice() : sortVarianceRows(ups, "delta", "desc").slice(0, cap);
  return { all: all, down: down, up: up, skuDown: skuDown, skuUp: skuUp };
}

/** Rows the All / Down / Up chips should render from a variance payload. */
export function variancePayloadRowsForTone(payload: CustomerVariancePayload, tone: CustomerVarianceTone) {
  if (tone === "down") return payload.downProducts || filterVarianceRows(payload.products, "down");
  if (tone === "up") return payload.upProducts || filterVarianceRows(payload.products, "up");
  return payload.products;
}

export function rollupVarianceProductLines(products: CustomerVarianceRow[]) {
  const byLine: Record<string, { ytd: number; lytd: number }> = {};
  for (let i = 0; i < products.length; i++) {
    const line = products[i].productLine || "Unknown";
    if (!byLine[line]) byLine[line] = { ytd: 0, lytd: 0 };
    byLine[line].ytd += products[i].ytd;
    byLine[line].lytd += products[i].lytd;
  }
  const keys = Object.keys(byLine);
  const out: CustomerVarianceRow[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    out.push(
      shapeVarianceRow({
        key: key,
        label: key,
        productLine: key,
        ytd: byLine[key].ytd,
        lytd: byLine[key].lytd,
      })
    );
  }
  return sortVarianceRows(out);
}

export function buildCustomerVariancePayload(opts: {
  customer: string;
  customerName?: string;
  invoices?: number;
  period: CustomerVariancePeriod;
  products: RawCustomerVarianceProduct[];
  productLimit?: number;
  /** Invoice-header merchandise for the same dates. This is the account total. */
  account?: { ytd?: unknown; lytd?: unknown; invoices?: unknown };
  /** Full product-line sum, independent of a capped SKU list. */
  lineTotals?: { ytd?: unknown; lytd?: unknown; invoices?: unknown };
  productLine?: string;
  priceGroup?: string;
}): CustomerVariancePayload {
  const customer = asText(opts.customer);
  const shaped: CustomerVarianceRow[] = [];
  let ytd = 0;
  let lytd = 0;
  for (let i = 0; i < opts.products.length; i++) {
    const raw = opts.products[i] || {};
    const sku = asText(raw.product) || "Unknown";
    const description = asText(raw.description);
    const productLine = asText(raw.productLine) || "Unknown";
    const row = shapeVarianceRow({
      key: sku,
      label: description && description !== sku ? sku + " · " + description : sku,
      sku: sku,
      description: description,
      productLine: productLine,
      ytd: raw.ytd,
      lytd: raw.lytd,
    });
    if (row.ytd === 0 && row.lytd === 0) continue;
    ytd += row.ytd;
    lytd += row.lytd;
    shaped.push(row);
  }
  const products = sortVarianceRows(shaped);
  const productLines = rollupVarianceProductLines(products);
  const limit = opts.productLimit != null ? opts.productLimit : 400;
  const capped = capVarianceRowsByDirection(products, limit);
  const shown = capped.all;
  let shownYtd = 0;
  let shownLytd = 0;
  for (let i = 0; i < shown.length; i++) {
    shownYtd += shown[i].ytd;
    shownLytd += shown[i].lytd;
  }
  const lineYtd = opts.lineTotals ? asNumber(opts.lineTotals.ytd) : ytd;
  const lineLytd = opts.lineTotals ? asNumber(opts.lineTotals.lytd) : lytd;
  const lineInvoices = opts.lineTotals
    ? Math.max(0, Math.round(asNumber(opts.lineTotals.invoices)))
    : Math.max(0, Math.round(asNumber(opts.invoices)));
  const headerYtd = opts.account ? asNumber(opts.account.ytd) : lineYtd;
  const headerLytd = opts.account ? asNumber(opts.account.lytd) : lineLytd;
  const headerInvoices = opts.account
    ? Math.max(0, Math.round(asNumber(opts.account.invoices)))
    : lineInvoices;
  const accountDelta = varianceDelta(headerYtd, headerLytd);
  const coverage: CustomerVarianceCoverage = {
    headerYtd: headerYtd,
    headerLytd: headerLytd,
    headerInvoices: headerInvoices,
    lineYtd: lineYtd,
    lineLytd: lineLytd,
    lineInvoices: lineInvoices,
    excludedYtd: headerYtd - lineYtd,
    excludedLytd: headerLytd - lineLytd,
    excludedInvoices: headerInvoices - lineInvoices,
    productLine: asText(opts.productLine),
    priceGroup: asText(opts.priceGroup),
    skuRows: products.length,
    skuShown: shown.length,
    skuDown: capped.skuDown,
    skuUp: capped.skuUp,
    omittedYtd: ytd - shownYtd,
    omittedLytd: lytd - shownLytd,
    skuListYtd: ytd,
    skuListShort: Math.abs(ytd - lineYtd) >= 0.5 || Math.abs(lytd - lineLytd) >= 0.5,
  };
  return {
    customer: customer,
    customerName: asText(opts.customerName) || customer,
    source: "invoice-line-ext",
    period: opts.period,
    customerTotal: {
      ytd: headerYtd,
      lytd: headerLytd,
      delta: accountDelta,
      pct: variancePct(headerYtd, headerLytd),
      direction: varianceDirection(accountDelta),
      invoices: headerInvoices,
      products: products.length,
      productLines: productLines.length,
    },
    products: shown,
    downProducts: capped.down,
    upProducts: capped.up,
    productLines: productLines,
    coverage: coverage,
  };
}

export function customer360VarianceApiHref(customer?: string | null) {
  const id = asText(customer);
  if (!id) return CUSTOMER_360_VARIANCE_API_PREFIX;
  return CUSTOMER_360_VARIANCE_API_PREFIX + "/" + encodeURIComponent(id) + CRM_ACCOUNT_VARIANCE_API_SUFFIX;
}

export function emptyCustomerVariancePayload(
  customer: string,
  period: CustomerVariancePeriod,
  error?: string
): CustomerVariancePayload & { error?: string } {
  const payload = buildCustomerVariancePayload({
    customer: customer,
    period: period,
    products: [],
  });
  if (error) return Object.assign({}, payload, { error: error });
  return payload;
}

export type CustomerVarianceSoftnessLine = {
  label: string;
  delta: number;
  pct: number | null;
};

/** Compact “why this account is soft” — totals + the worst down product line. */
export type CustomerVarianceSoftness = {
  customer: string;
  customerName: string;
  direction: CustomerVarianceDirection;
  ytd: number;
  lytd: number;
  delta: number;
  pct: number | null;
  currentKind: "YTD" | "MTD";
  vsLabel: string;
  productsDown: number;
  linesDown: number;
  topDownLine: CustomerVarianceSoftnessLine | null;
};

export function softnessFromVariancePayload(payload: CustomerVariancePayload): CustomerVarianceSoftness {
  const downLines = filterVarianceRows(payload.productLines, "down");
  const top = downLines[0] || null;
  return {
    customer: payload.customer,
    customerName: payload.customerName,
    direction: payload.customerTotal.direction,
    ytd: payload.customerTotal.ytd,
    lytd: payload.customerTotal.lytd,
    delta: payload.customerTotal.delta,
    pct: payload.customerTotal.pct,
    currentKind: payload.period.currentKind,
    vsLabel: payload.period.vsLabel,
    productsDown: payload.coverage.skuDown,
    linesDown: downLines.length,
    topDownLine: top
      ? { label: top.productLine || top.label, delta: top.delta, pct: top.pct }
      : null,
  };
}

export function buildVarianceSoftness(opts: {
  customer: string;
  customerName?: string;
  period: CustomerVariancePeriod;
  products?: RawCustomerVarianceProduct[];
  lines?: RawCustomerVarianceProduct[];
}): CustomerVarianceSoftness {
  const fromProducts = Array.isArray(opts.products) ? opts.products : [];
  const fromLines = Array.isArray(opts.lines) ? opts.lines : [];
  const raw = fromProducts.length ? fromProducts : fromLines;
  const payload = buildCustomerVariancePayload({
    customer: opts.customer,
    customerName: opts.customerName,
    period: opts.period,
    products: raw.map(function (row) {
      if (fromProducts.length) return row;
      const line = asText(row.productLine) || asText(row.product) || "Unknown";
      return {
        product: line,
        description: line,
        productLine: line,
        ytd: row.ytd,
        lytd: row.lytd,
      };
    }),
  });
  return softnessFromVariancePayload(payload);
}
