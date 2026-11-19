import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { loadWarehouseCore } from "../../../../lib/opsWarehouseCore";
import { parseOpsQuery } from "../../../../lib/opsQuery";
import { demoJson } from "../../../../lib/demo/session";
import { resolveDemoOpsQuery } from "../../../../lib/demo/resolveIdentityFilter";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const runtime = "nodejs";

/**
 * Isolated first-paint lambda for Warehouse Readiness.
 * Do not import opsLib from this file — Next traces backorders / writers /
 * cycle-times into the bundle.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const q = await resolveDemoOpsQuery(
      Object.assign({}, parseOpsQuery(request, scoped.salesmanScope), { companyTag: scoped.companyTag })
    );
    return demoJson(await loadWarehouseCore(q));
  } catch (e: any) {
    return internalErrorResponse(e, "ops/warehouse/core");
  }
}
