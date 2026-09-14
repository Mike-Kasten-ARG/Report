import { emptyToNull } from "./drilldown";
import { loadInvoiceDrilldown } from "./loadInvoiceDrilldown";
import { loadOpenOrderDrilldown } from "./loadOpenOrderDrilldown";

export async function loadDrilldown(request: Request, options?: { allRows?: boolean }) {
  const dash = emptyToNull(new URL(request.url).searchParams.get("dash")) || "invoice";
  if (dash === "orders" || dash === "quotes") {
    return loadOpenOrderDrilldown(request, dash, options);
  }
  return loadInvoiceDrilldown(request, options);
}
