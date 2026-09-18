import { NextResponse } from "next/server";
import { auth } from "../../../auth";
import { requireProductSession } from "../auth/sessionTenant";
import { resolveCrmTenantId } from "./accountsModel";

export async function crmActivityTenantId(): Promise<string> {
  const session = await auth();
  const user = session && session.user;
  return resolveCrmTenantId({
    tenantId: user && user.tenantId,
    tenantCompanyTag: user && user.tenantCompanyTag,
  });
}

export async function requireCrmActivityApi(): Promise<
  | { ok: true; tenantId: string; userId: string; username: string }
  | { ok: false; response: NextResponse }
> {
  const gated = await requireProductSession("crm");
  if (!gated.ok) return gated;
  const tenantId = await crmActivityTenantId();
  return { ok: true, tenantId: tenantId, userId: gated.userId, username: gated.username };
}
