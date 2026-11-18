import { NextResponse } from "next/server";
import { askMikeAdminActor } from "../../../lib/auth/askMikeAdmin";
import { requireAskMikeAdminApi } from "../../../lib/auth/askMikeAdminGate";
import { serializeAdminTenant } from "../../../lib/auth/adminTenants";
import {
  createManagedTenant,
  listManagedTenants,
  listUnmappedNteCompanyTags,
  tenantsWritePrivileges,
} from "../../../lib/auth/tenantStore";
import {
  DEFAULT_TENANT_PRODUCT_FLAGS,
  MASTER_PRODUCT_FLAGS,
} from "../../../lib/auth/productAccess";
import {
  loadAllTenantProductFlags,
  loadTenantProductFlags,
  productAccessWritePrivileges,
  PRODUCT_ACCESS_SETUP_ERROR,
} from "../../../lib/auth/productAccessStore";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const gated = await requireAskMikeAdminApi();
  if (!gated.ok) return gated.response;
  try {
    const [tenants, unmapped, priv, productPriv, productMap] = await Promise.all([
      listManagedTenants(),
      listUnmappedNteCompanyTags(),
      tenantsWritePrivileges(),
      productAccessWritePrivileges(),
      loadAllTenantProductFlags(),
    ]);
    return NextResponse.json({
      tenants: tenants.map(function (t) {
        return serializeAdminTenant(t, productMap[t.id] || { ...DEFAULT_TENANT_PRODUCT_FLAGS });
      }),
      unmappedNteTags: unmapped,
      canWrite: !!(priv.canInsert && priv.canUpdate),
      canWriteProducts: !!(productPriv.canInsert && productPriv.canUpdate),
      masterProducts: MASTER_PRODUCT_FLAGS,
      masterProductsLocked: true,
      productAccessSetupError:
        productPriv.canInsert && productPriv.canUpdate ? null : PRODUCT_ACCESS_SETUP_ERROR,
    });
  } catch (e: any) {
    return internalErrorResponse(e, "admin/tenants");
  }
}

export async function POST(request: Request) {
  const gated = await requireAskMikeAdminApi();
  if (!gated.ok) return gated.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const tenant = await createManagedTenant({
      name: body.name,
      companyTag: body.companyTag,
      slug: body.slug,
    });
    const products = await loadTenantProductFlags(tenant.id);
    const actor = askMikeAdminActor({ userId: gated.userId, username: gated.username, isMaster: true });
    await writeAuditEvent({
      request: request,
      tenantId: tenant.id,
      actorUserId: actor.actorId,
      actorUsername: actor.actorLabel,
      action: AUDIT_ACTIONS.TENANT_CREATE,
      entityType: "tenant",
      entityId: tenant.id,
      summary: "Created tenant " + tenant.displayLabel + " (" + tenant.company_tag + ")",
      after: {
        name: tenant.name,
        companyTag: tenant.company_tag,
        slug: tenant.slug,
        active: tenant.active,
        products: products,
      },
    });
    return NextResponse.json({ ok: true, tenant: serializeAdminTenant(tenant, products) });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create tenant";
    if (msg.indexOf("TODO(backend)") < 0) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "admin/tenants");
  }
}
