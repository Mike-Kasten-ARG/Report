export type ExecutiveOverviewLoadMode = "core" | "slices" | "full";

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
  if ("momDelta" in payload) out.momDelta = payload.momDelta;
  if ("monthScore" in payload) out.monthScore = payload.monthScore;
  if ("priorMonthScore" in payload) out.priorMonthScore = payload.priorMonthScore;
  if ("arOverdue" in payload) out.arOverdue = payload.arOverdue;
  if ("arOverduePct" in payload) out.arOverduePct = payload.arOverduePct;
  if ("arOverdueReady" in payload) out.arOverdueReady = payload.arOverdueReady;
  if ("arOverdueError" in payload) out.arOverdueError = payload.arOverdueError;
  if ("exceptionsReady" in payload) out.exceptionsReady = payload.exceptionsReady;
  if ("sections" in payload) out.sections = payload.sections;
  return out;
}
