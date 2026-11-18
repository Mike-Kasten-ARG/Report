import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { loadInventoryOverviewCore } from "../../../../lib/inventoryOverviewCore";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const runtime = "nodejs";

/**
 * Isolated first-paint lambda for Inventory Overview.
 * Do not import the SKU bundle loader from this file.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    return demoJson(await loadInventoryOverviewCore(scoped.companyTag));
  } catch (e: any) {
    return internalErrorResponse(e, "inventory/overview/core");
  }
}
