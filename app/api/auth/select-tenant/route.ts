import { NextResponse } from "next/server";
import { getAuthSession } from "../../../lib/auth/sessionTenant";
import {
  FORBIDDEN_TENANT,
  loadSelectTenantMemberships,
  requestedSelectTenantValue,
  validateSelectTenantRequest,
} from "../../../lib/auth/tenantSelection";
import { listMembershipTenants, pickableTenantsForUser, userCanActivateTenant } from "../../../lib/auth/users";
import { isUuid } from "../../../lib/dashboards/ids";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/auth/select-tenant
 * Validates tenantSelection (uuid or company tag) against public.memberships
 * and returns 403 {error:'Forbidden tenant'} BEFORE the client calls update().
 */
export async function POST(request: Request) {
  const session = await getAuthSession();
  const user = session && session.user;
  if (!user || !user.userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const requested = requestedSelectTenantValue(body);
  const memberships = await loadSelectTenantMemberships(user.userId, listMembershipTenants);
  const checked = validateSelectTenantRequest({
    requested: requested,
    memberships: memberships,
    isMaster: !!user.isMaster,
    forceDemo: !!user.forceDemo,
  });
  if (!checked.ok) {
    if (user.isMaster && requested && requested.toLowerCase() !== "all") {
      const byId = isUuid(requested)
        ? await userCanActivateTenant({
            userId: user.userId,
            isMaster: true,
            tenantId: requested,
          })
        : null;
      if (byId) {
        return NextResponse.json({
          ok: true,
          tenantSelection: byId.id,
          tenantId: byId.id,
          companyTag: byId.company_tag,
        });
      }
      const pickable = await pickableTenantsForUser({ userId: user.userId, isMaster: true });
      const lower = requested.toLowerCase();
      for (let i = 0; i < pickable.length; i++) {
        const tag = String(pickable[i].company_tag || "").trim();
        if (tag && tag.toLowerCase() === lower) {
          return NextResponse.json({
            ok: true,
            tenantSelection: pickable[i].id,
            tenantId: pickable[i].id,
            companyTag: tag,
          });
        }
      }
    }
    return NextResponse.json({ error: FORBIDDEN_TENANT }, { status: 403 });
  }
  return NextResponse.json({
    ok: true,
    tenantSelection: checked.tenantSelection,
    tenantId: checked.tenantId,
    companyTag: checked.tag,
  });
}
