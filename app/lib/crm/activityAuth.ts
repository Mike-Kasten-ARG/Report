import { NextResponse } from "next/server";
import { auth } from "../../../auth";
import { TenantAuthError } from "../auth/sessionTenant";
import { type CrmBookScope } from "../auth/crmRoles";
import { requireCrmAccountsApi } from "./accountsAuth";
import { resolveCrmTenantId } from "./accountsModel";

export async function crmActivityTenantId(): Promise<string> {
  const session = await auth();
  const user = session && session.user;
  const tenantId = resolveCrmTenantId({
    tenantId: user && user.tenantId,
    tenantCompanyTag: user && user.tenantCompanyTag,
  });
  if (!tenantId) {
    throw new TenantAuthError(403, "Select a tenant");
  }
  return tenantId;
}

export async function requireCrmActivityApi(request?: Request): Promise<
  | {
      ok: true;
      tenantId: string;
      companyTag: string;
      userId: string;
      username: string;
      isMaster: boolean;
      scope: CrmBookScope;
    }
  | { ok: false; response: NextResponse }
> {
  return requireCrmAccountsApi(request);
}
