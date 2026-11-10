import { PICK_ONE_TENANT } from "./tenantScopeConstants";

export type ExecutiveOverviewLoadMode = "core" | "slices" | "full";

/** Wave 2 owns AR / shorts / purchasing / forecast loaders. Combined must not show one tenant's numbers. */
export const COMBINED_UNCONVERTED_SLICES = {
  ar: PICK_ONE_TENANT,
  purchasing: PICK_ONE_TENANT,
  shorts: PICK_ONE_TENANT,
  forecasts: PICK_ONE_TENANT,
};

export function combinedArUnavailable() {
  return {
    ar: null as number | null,
    arOverdue: null as number | null,
    arOverduePct: null as number | null,
    arOverdueReady: false,
    arOverdueError: PICK_ONE_TENANT,
  };
}

/** A missing or failed ledger is null. A successful zero stays zero. */
export function ledgerAmount(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Working capital is null when any of AR, inventory, or AP did not load. */
export function ledgerWorkingCapital(ar: number | null, inventory: number | null, ap: number | null): number | null {
  if (ar == null || inventory == null || ap == null) return null;
  return ar + inventory - ap;
}

export function applyCombinedUnconverted(
  payload: Record<string, unknown> | null,
  scope: { mode: string } | null | undefined
): Record<string, unknown> | null {
  if (!payload || !scope || scope.mode !== "combined") return payload;
  payload.unconvertedCombined = COMBINED_UNCONVERTED_SLICES;
  payload.ar = null;
  payload.arOverdue = null;
  payload.arOverduePct = null;
  payload.arOverdueReady = false;
  payload.arOverdueError = PICK_ONE_TENANT;
  payload.workingCapital = null;
  payload.shortValue = null;
  payload.atRiskSkus = null;
  payload.overdueOpenPos = null;
  payload.openPoCount = null;
  payload.openPoValue = null;
  payload.predictions = [];
  payload.predictionGroups = [];
  payload.forecastsReady = false;
  const sections = Object.assign({}, (payload.sections as Record<string, unknown>) || {});
  sections.forecasts = "unavailable";
  sections.arOverdue = "unavailable";
  payload.sections = sections;
  return payload;
}

/** core = cheap KPIs first; slices = ops/shorts/orders/quotes/forecasts. Default is one full payload. */
export function executiveOverviewLoadMode(searchParams: URLSearchParams): ExecutiveOverviewLoadMode {
  if (searchParams.get("core") === "1") return "core";
  if (searchParams.get("slices") === "1") return "slices";
  return "full";
}

/** AR only needs invoice_h when a salesman filter requires the header name. */
export function shouldJoinInvoiceHForAr(salesman: string | null) {
  return !!(salesman && String(salesman).trim());
}

export function slicesShouldLoadCore(mode: ExecutiveOverviewLoadMode) {
  return mode !== "slices";
}

/** Give Morning Brief core SQL a head start before sidebar DISTINCT scans on invoice_h. */
export const BRIEF_FILTERS_DEFER_MS = 800;

export function briefFiltersDeferMs(pathname: string) {
  if (pathname === "/executive-overview" || pathname === "/operations-dash/overview") return BRIEF_FILTERS_DEFER_MS;
  return 0;
}

/** Slices must not echo core money/headline fields — Object.assign would zero KPIs. */
export function pickBriefSlicePayload(payload: Record<string, unknown>) {
  const out: Record<string, unknown> = {
    partial: "slices",
    fillRate: payload.fillRate,
    backorderRate: payload.backorderRate,
    shortValue: payload.shortValue,
    atRiskSkus: payload.atRiskSkus,
    openOrders: payload.openOrders,
    openOrderSales: payload.openOrderSales,
    agedOpenOrders: payload.agedOpenOrders,
    agedOpenSales: payload.agedOpenSales,
    expiringQuotes: payload.expiringQuotes,
    expiringQuoteDollars: payload.expiringQuoteDollars,
    overdueOpenPos: payload.overdueOpenPos,
    openPoCount: payload.openPoCount,
    openPoValue: payload.openPoValue,
    predictions: payload.predictions,
    predictionGroups: payload.predictionGroups,
    predictDisclaimer: payload.predictDisclaimer,
    predictAsOf: payload.predictAsOf,
    exceptions: payload.exceptions,
    hrefs: payload.hrefs,
  };
  if ("lmtd" in payload) out.lmtd = payload.lmtd;
  if ("lytd" in payload) out.lytd = payload.lytd;
  if ("lytdGp" in payload) out.lytdGp = payload.lytdGp;
  if ("salesScoreTotals" in payload && payload.salesScoreTotals) out.salesScoreTotals = payload.salesScoreTotals;
  if ("momDelta" in payload) out.momDelta = payload.momDelta;
  if ("monthScore" in payload) out.monthScore = payload.monthScore;
  if ("priorMonthScore" in payload) out.priorMonthScore = payload.priorMonthScore;
  if ("arOverdue" in payload) out.arOverdue = payload.arOverdue;
  if ("arOverduePct" in payload) out.arOverduePct = payload.arOverduePct;
  if ("arOverdueReady" in payload) out.arOverdueReady = payload.arOverdueReady;
  if ("arOverdueError" in payload) out.arOverdueError = payload.arOverdueError;
  if ("exceptionsReady" in payload) out.exceptionsReady = payload.exceptionsReady;
  if ("sections" in payload) out.sections = payload.sections;
  if ("unconvertedCombined" in payload) out.unconvertedCombined = payload.unconvertedCombined;
  return out;
}
