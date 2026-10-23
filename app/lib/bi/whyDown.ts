/**
 * BI V2 “Why is this down?” — question, context, and driver narrative.
 * No DB. Invoice $ drivers are assembled by whyDownLoad.ts from existing
 * nte_invoice_* reads (same windows as Invoice Dash variance).
 */

import { applySalesmanScope, parseSalesmanValue, type SalesmanScope } from "../auth/salesmanFilter";
import { formatVariancePct, variancePct, type InvoiceVarianceWindows, type VarianceCompare } from "../invoiceDashVariance";
import { applyDemoOverlay, isDemoSalesmanDisplayName, overlaySalesmanCode, overlaySalesmanName, overlaySalesmanQueryValue } from "../demo/overlay";
import { formatMoneyCompact } from "../format/display";

function moneyLabel(n: number | null | undefined) {
  if (n == null || !Number.isFinite(Number(n))) return "";
  return formatMoneyCompact(n, "");
}

export const WHY_DOWN_CHIP_LABEL = "Why is this down?";

export const WHY_DOWN_GUIDANCE =
  "Using only the attached house totals and ranked drivers, explain the move: current vs prior, then the top customers, product lines, and invoices causing it. If drivers are sparse, say so and point at Invoice Variance. No commissions. Do not invent names or amounts.";

export const WHY_DOWN_QUESTION = "Why is this down? " + WHY_DOWN_GUIDANCE;

/** Locked chip / typed “why is this down” — not generic Morning Brief “Ask why”. */
export const WHY_DOWN_ROUTER =
  /\bwhy is this down\b|\bwhy is it down\b|\bwhy is this (?:kpi |metric |number |score |grade )?down\b|\bwhy (?:is|are) .{0,80}\bdown\b|\bwhy is the sales grade slipping\b|\bwhy did .{0,60}(?:slip|drop|fall)\b/i;

export type WhyDownSurface = "brief" | "invoice-variance" | "scorecard";
export type WhyDownMetric = "invoice_sales" | "sales_grade" | "scorecard";
export type WhyDownEntityKind = "customer" | "salesman" | "vendor";
export type WhyDownDriverKind = "customer" | "salesman" | "line" | "invoice";

export type WhyDownContext = {
  kind: "bi-why-down";
  surface: WhyDownSurface;
  metric: WhyDownMetric;
  compare: VarianceCompare;
  label?: string;
  current?: number | null;
  prior?: number | null;
  currentLabel?: string;
  priorLabel?: string;
  pct?: number | null;
  delta?: number | null;
  entityKind?: WhyDownEntityKind | null;
  entityId?: string | null;
  entityName?: string | null;
  year?: string | null;
  month?: string | null;
  salesman?: string | null;
  branch?: string | null;
  productLine?: string | null;
  priceGroup?: string | null;
  customer?: string | null;
  vendor?: string | null;
};

export type WhyDownDriver = {
  kind: WhyDownDriverKind;
  id: string;
  name: string;
  current: number;
  prior: number;
  delta: number;
  pct: number | null;
  invoices?: number;
  priorInvoices?: number;
  invoice?: string;
  cust?: string;
  cust_num?: string;
  customerName?: string;
  salesman?: string;
  code?: string;
  productLine?: string;
  invDate?: string;
};

export type WhyDownUnit = "money" | "pts";

export type WhyDownHouse = {
  current: number;
  prior: number;
  delta: number;
  pct: number | null;
  invoices: number;
  priorInvoices: number;
  down: boolean;
};

export type WhyDownPayload = {
  kind: "bi-why-down";
  compare: VarianceCompare;
  metric: WhyDownMetric;
  label: string;
  unit: WhyDownUnit;
  windows: InvoiceVarianceWindows | null;
  house: WhyDownHouse | null;
  dollarHouse?: WhyDownHouse | null;
  customers: WhyDownDriver[];
  lines: WhyDownDriver[];
  invoices: WhyDownDriver[];
  salesmen: WhyDownDriver[];
  sparse: boolean;
  missing: string[];
  summary: string;
};

export const WHY_DOWN_DRIVER_LIMIT = 8;

export function isScorecardWhyDownMetric(metric?: WhyDownMetric | string | null) {
  return metric === "scorecard" || metric === "sales_grade";
}

function clean(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return "";
  const lower = text.toLowerCase();
  if (lower === "all" || lower === "unknown") return "";
  return text;
}

function asNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function isWhyDownQuestion(question: string): boolean {
  const q = String(question || "").trim();
  if (!q) return false;
  if (q === WHY_DOWN_QUESTION || q === WHY_DOWN_CHIP_LABEL) return true;
  if (q.indexOf("Why is this down?") === 0) return true;
  return WHY_DOWN_ROUTER.test(q);
}

export function displayWhyDownPrompt(question: string): string {
  const text = String(question || "");
  return isWhyDownQuestion(text) && (text === WHY_DOWN_QUESTION || text.indexOf(WHY_DOWN_GUIDANCE) >= 0)
    ? WHY_DOWN_CHIP_LABEL
    : text;
}

export function parseWhyDownCompare(raw: unknown): VarianceCompare {
  return String(raw || "").trim().toLowerCase() === "yoy" ? "yoy" : "mom";
}

export function isWhyDownContext(value: unknown): value is WhyDownContext {
  if (!value || typeof value !== "object") return false;
  const row = value as { kind?: unknown };
  return row.kind === "bi-why-down";
}

export function sanitizeWhyDownContext(value: unknown): WhyDownContext | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (row.kind !== "bi-why-down") return null;
  const surface = String(row.surface || "").trim();
  const metric = String(row.metric || "").trim();
  const next: WhyDownContext = {
    kind: "bi-why-down",
    surface: surface === "invoice-variance" || surface === "scorecard" ? surface : "brief",
    metric: metric === "sales_grade" || metric === "scorecard" ? metric : "invoice_sales",
    compare: parseWhyDownCompare(row.compare),
  };
  const label = clean(row.label);
  if (label) next.label = label.slice(0, 120);
  const current = asNumber(row.current);
  const prior = asNumber(row.prior);
  const pct = asNumber(row.pct);
  const delta = asNumber(row.delta);
  if (current != null) next.current = current;
  if (prior != null) next.prior = prior;
  if (pct != null) next.pct = pct;
  if (delta != null) next.delta = delta;
  const currentLabel = clean(row.currentLabel);
  const priorLabel = clean(row.priorLabel);
  if (currentLabel) next.currentLabel = currentLabel.slice(0, 40);
  if (priorLabel) next.priorLabel = priorLabel.slice(0, 40);
  const entityKind = String(row.entityKind || "").trim();
  if (entityKind === "customer" || entityKind === "salesman" || entityKind === "vendor") {
    next.entityKind = entityKind;
  }
  const entityId = clean(row.entityId);
  const entityName = clean(row.entityName);
  if (entityId) next.entityId = entityId.slice(0, 80);
  if (entityName) next.entityName = entityName.slice(0, 80);
  const year = clean(row.year);
  const month = clean(row.month);
  const salesman = clean(row.salesman);
  const branch = clean(row.branch);
  const productLine = clean(row.productLine);
  const priceGroup = clean(row.priceGroup);
  const customer = clean(row.customer);
  const vendor = clean(row.vendor);
  if (year) next.year = year;
  if (month) next.month = month;
  if (salesman) next.salesman = salesman;
  if (branch) next.branch = branch;
  if (productLine) next.productLine = productLine;
  if (priceGroup) next.priceGroup = priceGroup;
  if (customer) next.customer = customer;
  if (vendor) next.vendor = vendor;
  return next;
}

export function whyDownQuestion(_ctx?: WhyDownContext | null): string {
  return WHY_DOWN_QUESTION;
}

export function whyDownIsDown(input: { current?: number | null; prior?: number | null; delta?: number | null; pct?: number | null }) {
  const delta = asNumber(input.delta);
  if (delta != null) return delta < 0;
  const pct = asNumber(input.pct);
  if (pct != null) return pct < 0;
  const current = asNumber(input.current);
  const prior = asNumber(input.prior);
  if (current != null && prior != null) return current < prior;
  return false;
}

export function shapeWhyDownDriver(input: {
  kind: WhyDownDriverKind;
  id?: unknown;
  name?: unknown;
  current?: unknown;
  prior?: unknown;
  invoices?: unknown;
  priorInvoices?: unknown;
  invoice?: unknown;
  cust?: unknown;
  customerName?: unknown;
  salesman?: unknown;
  productLine?: unknown;
  invDate?: unknown;
}): WhyDownDriver | null {
  const id = clean(input.id) || clean(input.invoice);
  if (!id) return null;
  const current = Number(input.current) || 0;
  const prior = Number(input.prior) || 0;
  if (current === 0 && prior === 0) return null;
  const delta = Math.round((current - prior) * 100) / 100;
  const name = clean(input.name) || clean(input.customerName) || id;
  const row: WhyDownDriver = {
    kind: input.kind,
    id: id,
    name: name,
    current: current,
    prior: prior,
    delta: delta,
    pct: variancePct(current, prior),
  };
  const invoices = Number(input.invoices) || 0;
  const priorInvoices = Number(input.priorInvoices) || 0;
  if (invoices || priorInvoices) {
    row.invoices = invoices;
    row.priorInvoices = priorInvoices;
  }
  const invoice = clean(input.invoice);
  const cust = clean(input.cust);
  const customerName = clean(input.customerName) || (input.kind === "customer" || input.kind === "invoice" ? name : "");
  const salesman = clean(input.salesman);
  const productLine = clean(input.productLine);
  const invDate = clean(input.invDate);
  if (invoice) row.invoice = invoice;
  if (cust) {
    row.cust = cust;
    row.cust_num = cust;
  } else if (input.kind === "customer") {
    row.cust = id;
    row.cust_num = id;
  }
  if (customerName && (input.kind === "customer" || input.kind === "invoice")) {
    row.customerName = customerName;
  }
  if (salesman) {
    row.salesman = salesman;
    if (input.kind === "salesman") row.code = salesman;
  } else if (input.kind === "salesman") {
    row.salesman = id;
    row.code = id;
  }
  if (productLine || input.kind === "line") row.productLine = productLine || id;
  if (invDate) row.invDate = invDate;
  return row;
}

export function rankWhyDownDrivers(rows: WhyDownDriver[], limit = WHY_DOWN_DRIVER_LIMIT): WhyDownDriver[] {
  const out = rows.slice();
  out.sort(function (a, b) {
    if (a.delta !== b.delta) return a.delta - b.delta;
    const ap = a.pct == null ? 0 : a.pct;
    const bp = b.pct == null ? 0 : b.pct;
    if (ap !== bp) return ap - bp;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
  return out.slice(0, Math.max(1, limit));
}

export function downWhyDownDrivers(rows: WhyDownDriver[], limit = WHY_DOWN_DRIVER_LIMIT): WhyDownDriver[] {
  const downs: WhyDownDriver[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].delta < 0) downs.push(rows[i]);
  }
  return rankWhyDownDrivers(downs, limit);
}

function driverLine(row: WhyDownDriver) {
  const money = moneyLabel(row.delta);
  const pct = formatVariancePct(row.pct);
  const bits: string[] = [];
  if (row.kind === "invoice") bits.push(row.invoice || row.id);
  bits.push(row.name);
  if (money) bits.push(money);
  if (pct !== "N/A") bits.push(pct);
  if (row.kind === "invoice" && row.invDate) bits.push(row.invDate);
  return bits.join(" · ");
}

function isPtsWhyDown(payload: { unit?: WhyDownUnit; metric?: WhyDownMetric | string | null }) {
  return payload.unit === "pts";
}

export function formatWhyDownNarrative(payload: {
  label?: string;
  metric?: WhyDownMetric | string | null;
  unit?: WhyDownUnit;
  compare?: VarianceCompare;
  windows?: InvoiceVarianceWindows | null;
  house?: WhyDownHouse | null;
  dollarHouse?: WhyDownHouse | null;
  customers?: WhyDownDriver[];
  lines?: WhyDownDriver[];
  invoices?: WhyDownDriver[];
  salesmen?: WhyDownDriver[];
  missing?: string[];
  sparse?: boolean;
}): string {
  const house = payload.house || null;
  const windows = payload.windows || null;
  const label = String(payload.label || "This KPI").trim();
  const pts = isPtsWhyDown(payload);
  const currentLabel = windows ? windows.currentLabel : pts ? "this month" : "current";
  const priorLabel = windows ? windows.priorLabel : pts ? "last month" : "prior";
  const parts: string[] = [];

  if (house) {
    const direction = house.down ? "down" : house.delta > 0 ? "up" : "flat";
    if (pts) {
      const curr = house.current.toFixed(1);
      const prior = house.prior.toFixed(1);
      const deltaAbs = Number.isFinite(house.delta) ? Math.abs(house.delta).toFixed(1) : "";
      parts.push(
        label +
          " is " +
          curr +
          " pts (" +
          currentLabel +
          ") versus " +
          prior +
          " pts (" +
          priorLabel +
          ")" +
          (deltaAbs ? ", " + direction + " " + deltaAbs + " pts" : "") +
          "."
      );
      const dollars = payload.dollarHouse || null;
      if (dollars && !dollars.down && house.down) {
        const dollarPct = formatVariancePct(dollars.pct);
        parts.push(
          "Invoice merchandise is " +
            (dollars.delta > 0 ? "up" : "flat") +
            (dollarPct !== "N/A" ? " " + dollarPct : "") +
            " in the same window — the grade drop is mix versus last year, not house dollars."
        );
      }
    } else {
      const curr = moneyLabel(house.current) || "$0";
      const prior = moneyLabel(house.prior) || "$0";
      const delta = moneyLabel(house.delta);
      const pct = formatVariancePct(house.pct);
      parts.push(
        label +
          " is " +
          direction +
          " " +
          curr +
          " (" +
          currentLabel +
          ") versus " +
          prior +
          " (" +
          priorLabel +
          ")" +
          (delta ? ", " + delta : "") +
          (pct !== "N/A" ? " / " + pct : "") +
          "."
      );
      if (house.invoices || house.priorInvoices) {
        parts.push(
          "Invoice count " +
            (house.invoices || 0).toLocaleString("en-US") +
            " vs " +
            (house.priorInvoices || 0).toLocaleString("en-US") +
            " prior."
        );
      }
    }
  } else {
    parts.push(label + " does not have a house total in this window.");
  }

  const customers = payload.customers || [];
  const lines = payload.lines || [];
  const invoices = payload.invoices || [];
  const salesmen = payload.salesmen || [];

  if (customers.length) {
    parts.push(
      "Top customer drivers: " +
        customers
          .slice(0, 3)
          .map(function (row) {
            return driverLine(row);
          })
          .join("; ") +
        "."
    );
  }
  if (lines.length) {
    parts.push(
      "Top product-line drivers: " +
        lines
          .slice(0, 3)
          .map(function (row) {
            return driverLine(row);
          })
          .join("; ") +
        "."
    );
  }
  if (invoices.length) {
    parts.push(
      "Largest prior invoices on down accounts: " +
        invoices
          .slice(0, 3)
          .map(function (row) {
            return driverLine(row);
          })
          .join("; ") +
        "."
    );
  }
  if (salesmen.length) {
    parts.push(
      "Top salesman drivers: " +
        salesmen
          .slice(0, 3)
          .map(function (row) {
            return driverLine(row);
          })
          .join("; ") +
        "."
    );
  }

  const missing = payload.missing || [];
  if (payload.sparse || (!customers.length && !lines.length && !invoices.length)) {
    parts.push("Driver mix is sparse. Open Invoice Variance for the full salesman and customer table.");
  }
  if (missing.length) {
    parts.push("Unavailable: " + missing.join(", ") + ".");
  }
  return parts.join(" ");
}

export function assembleWhyDownPayload(input: {
  compare: VarianceCompare;
  metric?: WhyDownMetric;
  label?: string;
  unit?: WhyDownUnit;
  windows?: InvoiceVarianceWindows | null;
  house?: WhyDownHouse | null;
  dollarHouse?: WhyDownHouse | null;
  customers?: WhyDownDriver[];
  lines?: WhyDownDriver[];
  invoices?: WhyDownDriver[];
  salesmen?: WhyDownDriver[];
  missing?: string[];
}): WhyDownPayload {
  const customers = downWhyDownDrivers(input.customers || []);
  const lines = downWhyDownDrivers(input.lines || []);
  const invoices = rankWhyDownDrivers(input.invoices || []);
  const salesmen = downWhyDownDrivers(input.salesmen || []);
  const missing = (input.missing || []).slice();
  const sparse = !customers.length && !lines.length && !invoices.length;
  const metric = input.metric || "invoice_sales";
  const payload: WhyDownPayload = {
    kind: "bi-why-down",
    compare: input.compare,
    metric: metric,
    label: String(input.label || (isScorecardWhyDownMetric(metric) ? "Sales score" : "Invoice sales")).trim() ||
      (isScorecardWhyDownMetric(metric) ? "Sales score" : "Invoice sales"),
    unit: input.unit || "money",
    windows: input.windows || null,
    house: input.house || null,
    dollarHouse: input.dollarHouse || null,
    customers: customers,
    lines: lines,
    invoices: invoices,
    salesmen: salesmen,
    sparse: sparse,
    missing: missing,
    summary: "",
  };
  payload.summary = formatWhyDownNarrative(payload);
  return payload;
}

export function applyScorecardWhyDownHouse(
  payload: WhyDownPayload,
  scorecard?: {
    score?: unknown;
    grade?: unknown;
    mom?: { delta?: unknown; priorScore?: unknown; priorLabel?: unknown } | null;
  } | null,
  ctx?: WhyDownContext | null
): WhyDownPayload {
  if (!isScorecardWhyDownMetric(payload.metric)) return payload;
  const score = asNumber(scorecard && scorecard.score);
  const mom = scorecard && scorecard.mom ? scorecard.mom : null;
  const current = asNumber(ctx && ctx.current != null ? ctx.current : score);
  const prior = asNumber(ctx && ctx.prior != null ? ctx.prior : mom && mom.priorScore);
  let delta = asNumber(ctx && ctx.delta != null ? ctx.delta : mom && mom.delta);
  if (delta == null && current != null && prior != null) {
    delta = Math.round((current - prior) * 10) / 10;
  }
  if (current == null && prior == null && delta == null) return payload;
  const currN = current != null ? current : prior != null && delta != null ? Math.round((prior + delta) * 10) / 10 : 0;
  const priorN = prior != null ? prior : current != null && delta != null ? Math.round((current - delta) * 10) / 10 : 0;
  const deltaN = delta != null ? delta : Math.round((currN - priorN) * 10) / 10;
  const house: WhyDownHouse = {
    current: currN,
    prior: priorN,
    delta: deltaN,
    pct: priorN !== 0 ? Math.round((deltaN / Math.abs(priorN)) * 1000) / 10 : null,
    invoices: 0,
    priorInvoices: 0,
    down: deltaN < 0,
  };
  const next: WhyDownPayload = Object.assign({}, payload, {
    unit: "pts" as WhyDownUnit,
    label: String((ctx && ctx.label) || payload.label || "Sales score").trim() || "Sales score",
    house: house,
    dollarHouse: payload.house,
  });
  const priorLabel = mom && mom.priorLabel ? String(mom.priorLabel).trim() : "";
  if (priorLabel && next.windows) {
    next.windows = Object.assign({}, next.windows, {
      currentLabel: "this month",
      priorLabel: priorLabel,
    });
  }
  next.summary = formatWhyDownNarrative(next);
  return next;
}

export function whyDownLoadInputFromContext(
  companyTag: string | null,
  ctx: {
    year?: string | null;
    month?: string | null;
    salesman?: string | null;
    branch?: string | null;
    productLine?: string | null;
    priceGroup?: string | null;
    customer?: string | null;
    whyDownContext?: WhyDownContext | null;
    salesmanScope?: SalesmanScope | null;
    tenantScope?: { tenantTags?: string[] | null } | null;
  },
  scope?: SalesmanScope | null
) {
  const extra = ctx.whyDownContext || null;
  const yearRaw = extra && extra.year ? extra.year : ctx.year;
  const monthRaw = extra && extra.month ? extra.month : ctx.month;
  const yearN = yearRaw ? parseInt(String(yearRaw), 10) : NaN;
  const monthN = monthRaw ? parseInt(String(monthRaw), 10) : NaN;
  let customer = clean(extra && extra.customer ? extra.customer : ctx.customer);
  let salesman = clean(extra && extra.salesman ? extra.salesman : ctx.salesman);
  if (extra && extra.entityKind === "customer" && extra.entityId) customer = extra.entityId;
  if (extra && extra.entityKind === "salesman" && extra.entityId) salesman = extra.entityId;
  const scopedSalesman = applySalesmanScope(
    parseSalesmanValue(salesman),
    scope != null ? scope : ctx.salesmanScope
  );
  return {
    companyTag: companyTag,
    tenantScope: ctx.tenantScope || null,
    year: Number.isInteger(yearN) ? yearN : null,
    month: Number.isInteger(monthN) ? monthN : null,
    compare: extra ? extra.compare : ("mom" as VarianceCompare),
    salesman: scopedSalesman.salesman,
    branch: clean(extra && extra.branch ? extra.branch : ctx.branch) || null,
    productLine: clean(extra && extra.productLine ? extra.productLine : ctx.productLine) || null,
    priceGroup: clean(extra && extra.priceGroup ? extra.priceGroup : ctx.priceGroup) || null,
    customer: customer || null,
    metric: extra ? extra.metric : ("invoice_sales" as WhyDownMetric),
    label: extra && extra.label ? extra.label : undefined,
  };
}

export function whyDownContextFromFilters(
  surface: WhyDownSurface,
  metric: WhyDownMetric,
  compare: VarianceCompare,
  filters?: {
    year?: string | number | null;
    month?: string | number | null;
    salesman?: string | null;
    branch?: string | null;
    productLine?: string | null;
    priceGroup?: string | null;
    customer?: string | null;
    vendor?: string | null;
  } | null,
  extra?: Partial<WhyDownContext> & { currentLabel?: string | null; priorLabel?: string | null }
): WhyDownContext {
  const src = filters || {};
  return sanitizeWhyDownContext(
    Object.assign(
      {
        kind: "bi-why-down",
        surface: surface,
        metric: metric,
        compare: compare,
        year: src.year,
        month: src.month,
        salesman: src.salesman,
        branch: src.branch,
        productLine: src.productLine,
        priceGroup: src.priceGroup,
        customer: src.customer,
        vendor: src.vendor,
      },
      extra || {}
    )
  ) as WhyDownContext;
}

function overlayAskSalesmanIdentity(raw: unknown, preferCode?: boolean) {
  const key = clean(raw);
  if (!key) return key;
  if (isDemoSalesmanDisplayName(key)) return key;
  if (preferCode && key.indexOf(" ") < 0 && key.length <= 6) return overlaySalesmanCode(key);
  return overlaySalesmanName(key);
}

/** LLM / drawer copy only. SQL still uses the unsanitized context. */
export function overlayWhyDownContextForDisplay(value: WhyDownContext | null | undefined): WhyDownContext | null {
  if (!value) return null;
  const next: WhyDownContext = Object.assign({}, value);
  if (next.salesman) next.salesman = overlaySalesmanQueryValue(next.salesman);
  if (next.entityKind === "salesman") {
    if (next.entityId) next.entityId = overlaySalesmanQueryValue(next.entityId);
    if (next.entityName && !isDemoSalesmanDisplayName(next.entityName)) {
      next.entityName = overlaySalesmanName(next.entityName);
    }
  }
  const rawId = clean(value.entityId);
  const shownName = clean(next.entityName) || clean(next.entityId);
  if (next.label && rawId && shownName && rawId !== shownName && next.label.indexOf(rawId) >= 0) {
    next.label = next.label.split(rawId).join(shownName);
  }
  return next;
}

/** Ask Mike tool JSON: overlay salesman identity keys the generic mapper leaves real. */
export function overlayWhyDownAskPayload<T extends WhyDownPayload | Record<string, unknown>>(payload: T): T {
  const shown = applyDemoOverlay(payload) as WhyDownPayload & Record<string, unknown>;
  const priorList = Array.isArray((payload as WhyDownPayload).salesmen) ? (payload as WhyDownPayload).salesmen : [];
  const salesmen = Array.isArray(shown.salesmen) ? shown.salesmen : [];
  shown.salesmen = salesmen.map(function (row) {
    if (!row || typeof row !== "object") return row;
    const prior = row as WhyDownDriver;
    const next: WhyDownDriver = Object.assign({}, prior);
    const key = clean(prior.id) || clean(prior.salesman) || clean(prior.code) || clean(prior.name);
    if (next.id) next.id = overlayAskSalesmanIdentity(next.id);
    if (next.code) next.code = overlayAskSalesmanIdentity(next.code, true);
    if (next.salesman) next.salesman = overlayAskSalesmanIdentity(prior.salesman || key);
    if (next.name && key && !isDemoSalesmanDisplayName(next.name)) {
      next.name = overlaySalesmanName(key);
    }
    return next;
  });
  if (typeof shown.label === "string" && shown.label.trim()) {
    let label = shown.label;
    for (let i = 0; i < priorList.length; i++) {
      const raw = clean(priorList[i] && (priorList[i].id || priorList[i].salesman || priorList[i].name));
      if (!raw || isDemoSalesmanDisplayName(raw)) continue;
      const demo = overlaySalesmanName(raw);
      if (demo && label.indexOf(raw) >= 0) label = label.split(raw).join(demo);
    }
    shown.label = label;
  }
  shown.summary = formatWhyDownNarrative(shown);
  return shown as T;
}
