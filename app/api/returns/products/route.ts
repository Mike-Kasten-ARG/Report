// @ts-nocheck
import { loadReturnProducts } from "../../../lib/returnsLib";
import { parseReturnsQuery } from "../../../lib/returnsQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoReturnsQuery } from "../../../lib/demo/resolveIdentityFilter";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateReturnsProducts } from "../../../lib/whatIf/restate";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoReturnsQuery(
      Object.assign({}, parseReturnsQuery(request, scoped.salesmanScope), { companyTag: companyTag })
    );
    const [scales, data] = await Promise.all([loadWhatIfScales(request), loadReturnProducts(q)]);
    return demoJson(scales ? restateReturnsProducts(data, scales) : data);
  } catch (e: any) {
    return internalErrorResponse(e, "returns/products");
  }
}
