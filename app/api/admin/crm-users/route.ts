import { NextResponse } from "next/server";
import { requireAskMikeAdminApi } from "../../../lib/auth/askMikeAdminGate";
import { loadCrmUserMasterList } from "../../../lib/admin/crmUserMasterLoad";
import { serializeTenants } from "../../../lib/admin/userMasterLoad";
import { listActiveTenants } from "../../../lib/auth/users";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const scoped = await requireAskMikeAdminApi();
  if (!scoped.ok) return scoped.response;
  try {
    const url = new URL(request.url);
    let tenantId = String(url.searchParams.get("tenantId") || "").trim();
    if (!tenantId) {
      const tenants = await listActiveTenants();
      tenantId = tenants[0] ? tenants[0].id : "";
      if (!tenantId) {
        return NextResponse.json({
          tenant: null,
          tenants: serializeTenants(tenants),
          users: [],
          tenantCrm: false,
          error: null,
        });
      }
    }
    const payload = await loadCrmUserMasterList(tenantId);
    return NextResponse.json(payload);
  } catch (e: any) {
    return internalErrorResponse(e, "admin/crm-users");
  }
}
