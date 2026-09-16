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
