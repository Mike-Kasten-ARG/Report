import { DEMAND_WEEKS } from "./inventoryQuery";

/** Weeks-in-year used by Inventory Overview turnover: (12-week $ × 52/12) / stock value. */
export const WEEKS_PER_YEAR = 52;

export const ANNUALIZE_12W = WEEKS_PER_YEAR / DEMAND_WEEKS;

export type RatioResult = {
  value: number | null;
  infinite: boolean;
};

/**
 * Divide `numerator / denominator`. Infinite when the numerator is nonzero and
 * the denominator is not positive (sold or earned GP with no stock $).
 */
export function ratioOrInfinite(numerator: number, denominator: number): RatioResult {
  const num = Number(numerator) || 0;
  const den = Number(denominator) || 0;
  if (den > 0) return { value: num / den, infinite: false };
  if (num !== 0) return { value: null, infinite: true };
  return { value: 0, infinite: false };
}

/** Inventory Overview turns: annualized 12-week LINE.EXT / stock value. */
export function annualizedTurns(sales12w: number, inventoryValue: number): RatioResult {
  return ratioOrInfinite((Number(sales12w) || 0) * ANNUALIZE_12W, inventoryValue);
}

/**
 * Operational GMROI: annualized 12-week LINE.NET.GP$ / stock value.
 * Identity: GMROI = GM% × inventory turns when sales and inventory are positive.
 */
export function annualizedGmroi(gp12w: number, inventoryValue: number): RatioResult {
  return ratioOrInfinite((Number(gp12w) || 0) * ANNUALIZE_12W, inventoryValue);
}

/**
 * Period GMROI (GL-shaped): 12-week LINE.NET.GP$ / stock value, not annualized.
 * GL Dash GMROI is YTD GL gross profit / GL inventory (company ledger).
 */
export function periodGmroi(gp12w: number, inventoryValue: number): RatioResult {
  return ratioOrInfinite(gp12w, inventoryValue);
}

/** 12-week GP% = LINE.NET.GP$ / LINE.EXT. */
export function gmPct(gp12w: number, sales12w: number): number | null {
  const sales = Number(sales12w) || 0;
  if (!sales) return null;
  return (Number(gp12w) || 0) / sales;
}

/** Days inventory outstanding from annualized sales turns. */
export function daysInventory(turns: number | null): number | null {
  if (turns == null || !Number.isFinite(turns) || !(turns > 0)) return null;
  return 365 / turns;
}

/** Implied 12-week COGS from invoice sales minus invoice GP. */
export function cogs12w(sales12w: number, gp12w: number) {
  return (Number(sales12w) || 0) - (Number(gp12w) || 0);
}

/**
 * COGS turns (GL inventory-turnover shape): annualized (sales − GP) / stock value.
 * GL Dash uses annualized YTD COGS / GL inventory.
 */
export function annualizedCogsTurns(sales12w: number, gp12w: number, inventoryValue: number): RatioResult {
  return annualizedTurns(cogs12w(sales12w, gp12w), inventoryValue);
}

export function skuInventoryRatios(input: { sales12w: number; gp12w: number; inventoryValue: number }) {
  const sales12w = Number(input.sales12w) || 0;
  const gp12w = Number(input.gp12w) || 0;
  const inventoryValue = Number(input.inventoryValue) || 0;
  const turns = annualizedTurns(sales12w, inventoryValue);
  const gmroi = annualizedGmroi(gp12w, inventoryValue);
  const period = periodGmroi(gp12w, inventoryValue);
  const cogsTurns = annualizedCogsTurns(sales12w, gp12w, inventoryValue);
  return {
    sales12w: sales12w,
    gp12w: gp12w,
    cogs12w: cogs12w(sales12w, gp12w),
    inventoryValue: inventoryValue,
    gmPct: gmPct(gp12w, sales12w),
    turns: turns.value,
    turnsInfinite: turns.infinite,
    gmroi: gmroi.value,
    gmroiInfinite: gmroi.infinite,
    periodGmroi: period.value,
    periodGmroiInfinite: period.infinite,
    cogsTurns: cogsTurns.value,
    cogsTurnsInfinite: cogsTurns.infinite,
    dio: daysInventory(turns.value),
  };
}

export function fmtTurns(value: number | null, infinite?: boolean) {
  if (infinite) return "Infinity";
  if (value == null || !Number.isFinite(value)) return "—";
  return Number(value).toFixed(2);
}

export function fmtGmPct(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  return (value * 100).toFixed(1) + "%";
}

export function fmtDio(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  return Number(value).toFixed(1);
}
