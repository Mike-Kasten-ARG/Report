export const WHAT_IF_KINDS = [
  "gp-points",
  "gp-target",
  "sales-pct",
  "price-pct",
  "cost-pct",
  "volume-pct",
  "oo-clear-older",
  "oo-cancel-bo",
  "oo-ship-shippable",
  "oo-lose-largest",
  "oo-prioritize-margin",
  "oo-warehouse-capacity",
  "oo-supplier-delay",
  "quote-convert",
  "ret-pct",
  "ret-top-products",
  "ret-cap-rate",
  "ret-company-avg",
  "ret-worst-branch",
  "gl-sales-pct",
  "gl-opex-pct",
  "gl-gm-points",
  "gl-top-opex",
  "gl-payroll-pct",
  "gl-cogs-pct",
  "gl-rev-gm",
  "gl-dso-days",
  "gl-ar-amt",
  "gl-inv-pct",
  "gl-dpo-days",
  "gl-debt-amt",
  "gl-capex-amt",
  "gl-op-profit-amt",
  "ar-collect-pct",
  "ar-overdue-pct",
  "ar-top-overdue",
  "ar-largest-pct",
  "ar-overdue-share",
  "ar-ontime-pct",
  "ar-days-faster",
  "ap-pay-pct",
  "ap-overdue-pay",
  "ap-dpo-days",
  "ap-dpo-target",
  "ap-discount-capture",
  "ap-discount-pct",
  "inv-short-top",
  "inv-short-pct",
  "inv-buy-amt",
  "inv-receive-po",
  "inv-value-pct",
  "inv-gmroi-target",
  "inv-gm-points",
  "inv-demand-pct",
  "ops-fill-target",
  "ops-bo-pct",
  "ops-bo-older",
  "ops-bo-top",
  "ops-writer-pct",
  "ops-cycle-delay",
  "ops-whse-ex",
  "ops-fill-stock",
  "po-open-pct",
  "po-older",
  "po-commit-amt",
  "po-top-price",
  "po-delay-days",
  "po-activity-pct",
  "po-receive-pct",
  "po-no-promise",
] as const;

export const OPEN_ORDER_WHAT_IF_KINDS = [
  "oo-clear-older",
  "oo-cancel-bo",
  "oo-ship-shippable",
  "oo-lose-largest",
  "oo-prioritize-margin",
  "oo-warehouse-capacity",
  "oo-supplier-delay",
] as const;

export const QUOTE_WHAT_IF_KINDS = ["quote-convert"] as const;

export const RETURNS_WHAT_IF_KINDS = [
  "ret-pct",
  "ret-top-products",
  "ret-cap-rate",
  "ret-company-avg",
  "ret-worst-branch",
] as const;

export const GL_WHAT_IF_KINDS = [
  "gl-sales-pct",
  "gl-opex-pct",
  "gl-gm-points",
  "gl-top-opex",
  "gl-payroll-pct",
  "gl-cogs-pct",
  "gl-rev-gm",
  "gl-dso-days",
  "gl-ar-amt",
  "gl-inv-pct",
  "gl-dpo-days",
  "gl-debt-amt",
  "gl-capex-amt",
  "gl-op-profit-amt",
] as const;

export const AR_WHAT_IF_KINDS = [
  "ar-collect-pct",
  "ar-overdue-pct",
  "ar-top-overdue",
  "ar-largest-pct",
  "ar-overdue-share",
  "ar-ontime-pct",
  "ar-days-faster",
] as const;

export const AP_WHAT_IF_KINDS = [
  "ap-pay-pct",
  "ap-overdue-pay",
  "ap-dpo-days",
  "ap-dpo-target",
  "ap-discount-capture",
  "ap-discount-pct",
] as const;

export const INV_WHAT_IF_KINDS = [
  "inv-short-top",
  "inv-short-pct",
  "inv-buy-amt",
  "inv-receive-po",
  "inv-value-pct",
  "inv-gmroi-target",
  "inv-gm-points",
  "inv-demand-pct",
] as const;

export const OPS_WHAT_IF_KINDS = [
  "ops-fill-target",
  "ops-bo-pct",
  "ops-bo-older",
  "ops-bo-top",
  "ops-writer-pct",
  "ops-cycle-delay",
  "ops-whse-ex",
  "ops-fill-stock",
] as const;

export const PO_WHAT_IF_KINDS = [
  "po-open-pct",
  "po-older",
  "po-commit-amt",
  "po-top-price",
  "po-delay-days",
  "po-activity-pct",
  "po-receive-pct",
  "po-no-promise",
] as const;

export type WhatIfKind = (typeof WHAT_IF_KINDS)[number];
export type WhatIfHold = "cost" | "sales";

export type WhatIfScenario = {
  kind: WhatIfKind;
  /** Points of margin, a target GP%, or a percent change. */
  amount: number;
  /** For margin changes: cost means price (and sales) move. sales means the rate changes and dollars of sales stay put. */
  hold: WhatIfHold;
  /** Customer / company name for ret-company-avg. */
  name?: string;
};

export type WhatIfResult = {
  sales: number;
  gp: number;
  gpPct: number;
  cost: number;
  capped: boolean;
  note: string;
};

export type WhatIfSlice = {
  actualSales: number;
  actualGp: number;
  actualGpPct: number;
  sales: number;
  gp: number;
  gpPct: number;
  salesFactor: number;
  gpFactor: number | null;
  capped: boolean;
  note: string;
};

const MAX_GP_PCT = 99;
const MIN_GP_PCT = -200;

export function roundMoney(n: number) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function roundPct(n: number) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function scaleMoney(value: number, factor: number) {
  return roundMoney((Number(value) || 0) * factor);
}

export function isOpenOrderWhatIfKind(kind: string) {
  for (let i = 0; i < OPEN_ORDER_WHAT_IF_KINDS.length; i++) {
    if (OPEN_ORDER_WHAT_IF_KINDS[i] === kind) return true;
  }
  return false;
}

export function isQuoteWhatIfKind(kind: string) {
  for (let i = 0; i < QUOTE_WHAT_IF_KINDS.length; i++) {
    if (QUOTE_WHAT_IF_KINDS[i] === kind) return true;
  }
  return false;
}

export function isReturnsWhatIfKind(kind: string) {
  for (let i = 0; i < RETURNS_WHAT_IF_KINDS.length; i++) {
    if (RETURNS_WHAT_IF_KINDS[i] === kind) return true;
  }
  return false;
}

export function isGlWhatIfKind(kind: string) {
  for (let i = 0; i < GL_WHAT_IF_KINDS.length; i++) {
    if (GL_WHAT_IF_KINDS[i] === kind) return true;
  }
  return false;
}

export function isArWhatIfKind(kind: string) {
  for (let i = 0; i < AR_WHAT_IF_KINDS.length; i++) {
    if (AR_WHAT_IF_KINDS[i] === kind) return true;
  }
  return false;
}

export function isApWhatIfKind(kind: string) {
  for (let i = 0; i < AP_WHAT_IF_KINDS.length; i++) {
    if (AP_WHAT_IF_KINDS[i] === kind) return true;
  }
  return false;
}

export function isInvWhatIfKind(kind: string) {
  for (let i = 0; i < INV_WHAT_IF_KINDS.length; i++) {
    if (INV_WHAT_IF_KINDS[i] === kind) return true;
  }
  return false;
}

export function isOpsWhatIfKind(kind: string) {
  for (let i = 0; i < OPS_WHAT_IF_KINDS.length; i++) {
    if (OPS_WHAT_IF_KINDS[i] === kind) return true;
  }
  return false;
}

export function isPoWhatIfKind(kind: string) {
  for (let i = 0; i < PO_WHAT_IF_KINDS.length; i++) {
    if (PO_WHAT_IF_KINDS[i] === kind) return true;
  }
  return false;
}

export function identitySlice(): WhatIfSlice {
  return {
    actualSales: 0,
    actualGp: 0,
    actualGpPct: 0,
    sales: 0,
    gp: 0,
    gpPct: 0,
    salesFactor: 1,
    gpFactor: 1,
    capped: false,
    note: "",
  };
}

export function unitFactorFor(scenario: WhatIfScenario) {
  if (scenario.kind !== "volume-pct" && scenario.kind !== "sales-pct") return 1;
  const factor = 1 + scenario.amount / 100;
  return factor < 0 ? 0 : factor;
}

function emptyResult(): WhatIfResult {
  return { sales: 0, gp: 0, gpPct: 0, cost: 0, capped: false, note: "" };
}

function finish(sales: number, gp: number, cost: number, capped: boolean, note: string): WhatIfResult {
  const roundedSales = roundMoney(sales);
  const roundedGp = roundMoney(gp);
  return {
    sales: roundedSales,
    gp: roundedGp,
    gpPct: roundedSales ? roundPct((roundedGp / roundedSales) * 100) : 0,
    cost: roundMoney(cost),
    capped: capped,
    note: note,
  };
}

/**
 * Restate one sales / gross-profit pair.
 * Gross-profit points with cost held: product cost stays, so the selling price (merchandise sales) moves.
 * Gross-profit points with sales held: merchandise sales stay, so the dollars of margin come out of cost.
 */
export function applyWhatIf(sales: number, gp: number, scenario: WhatIfScenario): WhatIfResult {
  const actualSales = Number(sales) || 0;
  const actualGp = Number(gp) || 0;
  if (!actualSales && !actualGp) return emptyResult();

  const cost = actualSales - actualGp;
  const actualPct = actualSales ? (actualGp / actualSales) * 100 : 0;
  const kind = scenario.kind;
  const amount = Number(scenario.amount) || 0;

  if (kind === "gp-points" || kind === "gp-target") {
    let target = kind === "gp-target" ? amount : actualPct + amount;
    let capped = false;
    let note = "";
    if (target > MAX_GP_PCT) {
      target = MAX_GP_PCT;
      capped = true;
      note = "Margin is capped at 99% so the new price stays finite.";
    } else if (target < MIN_GP_PCT) {
      target = MIN_GP_PCT;
      capped = true;
      note = "Margin is capped so the result stays finite.";
    }

    if (scenario.hold === "sales") {
      return finish(actualSales, actualSales * (target / 100), actualSales - actualSales * (target / 100), capped, note);
    }

    if (Math.abs(cost) < 0.005) {
      return finish(
        actualSales,
        actualGp,
        0,
        true,
        "This book has no product cost, so changing the margin does not move sales."
      );
    }

    const denom = 1 - target / 100;
    const newSales = cost / denom;
    return finish(newSales, newSales - cost, cost, capped, note);
  }

  if (
    isOpenOrderWhatIfKind(kind) ||
    isQuoteWhatIfKind(kind) ||
    isReturnsWhatIfKind(kind) ||
    isGlWhatIfKind(kind) ||
    isArWhatIfKind(kind) ||
    isApWhatIfKind(kind) ||
    isInvWhatIfKind(kind) ||
    isOpsWhatIfKind(kind) ||
    isPoWhatIfKind(kind)
  ) {
    return finish(actualSales, actualGp, cost, false, "");
  }

  if (kind === "price-pct") {
    const factor = 1 + amount / 100;
    const newSales = actualSales * factor;
    return finish(newSales, newSales - cost, cost, false, "");
  }

  if (kind === "cost-pct") {
    const newCost = cost * (1 + amount / 100);
    return finish(actualSales, actualSales - newCost, newCost, false, "");
  }

  const factor = 1 + amount / 100;
  if (factor < 0) {
    return finish(0, 0, 0, true, "Sales cannot fall by more than 100%.");
  }
  return finish(actualSales * factor, actualGp * factor, cost * factor, false, "");
}

/** Book-level what-if, plus the factors that rebuild every invoice dashboard from it. */
export function sliceFromBook(sales: number, gp: number, scenario: WhatIfScenario): WhatIfSlice {
  const next = applyWhatIf(sales, gp, scenario);
  const actualSales = roundMoney(sales);
  const actualGp = roundMoney(gp);
  return {
    actualSales: actualSales,
    actualGp: actualGp,
    actualGpPct: actualSales ? roundPct((actualGp / actualSales) * 100) : 0,
    sales: next.sales,
    gp: next.gp,
    gpPct: next.gpPct,
    salesFactor: Math.abs(actualSales) >= 0.005 ? next.sales / actualSales : 1,
    gpFactor: Math.abs(actualGp) >= 0.005 ? next.gp / actualGp : null,
    capped: next.capped,
    note: next.note,
  };
}

export function scaleGp(sales: number, gp: number, slice: WhatIfSlice) {
  if (slice.gpFactor == null) {
    const newSales = scaleMoney(sales, slice.salesFactor);
    return roundMoney(newSales * (slice.gpPct / 100));
  }
  return scaleMoney(gp, slice.gpFactor);
}
