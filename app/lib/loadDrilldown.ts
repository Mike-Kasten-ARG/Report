// @ts-nocheck
import { emptyToNull } from "./drilldown";
import { loadApDrilldown } from "./loadApDrilldown";
import { loadArDrilldown } from "./loadArDrilldown";
import { loadInventoryDrilldown } from "./loadInventoryDrilldown";
import { loadInvoiceDrilldown } from "./loadInvoiceDrilldown";
import { loadOpenOrderDrilldown } from "./loadOpenOrderDrilldown";
import { loadPurchasingDrilldown } from "./loadPurchasingDrilldown";
import { loadReturnsDrilldown } from "./loadReturnsDrilldown";

export async function loadDrilldown(
  request: Request,
  options?: {
    allRows?: boolean;
    salesmanScope?: import("./auth/salesmanFilter").SalesmanScope | null;
    scope?: import("./tenant-scope").TenantScope;
  }
): Promise<any> {
  const dash = emptyToNull(new URL(request.url).searchParams.get("dash")) || "invoice";
  if (dash === "orders" || dash === "quotes") {
    return loadOpenOrderDrilldown(request, dash, options);
  }
  if (dash === "ar-open" || dash === "ar-paid") {
    return loadArDrilldown(request, dash, options);
  }
  if (dash === "ap-open" || dash === "ap-paid") {
    return loadApDrilldown(request, dash, options);
  }
  if (dash === "inventory") {
    return loadInventoryDrilldown(request, options);
  }
  if (dash === "purchasing") {
    return loadPurchasingDrilldown(request, options);
  }
  if (dash === "returns") {
    return loadReturnsDrilldown(request, options);
  }
  return loadInvoiceDrilldown(request, options);
}
