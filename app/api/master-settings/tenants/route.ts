import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import {
  createManagedTenant,
  listManagedTenants,
  listUnmappedNteCompanyTags,
  setManagedTenantActive,
  tenantsWritePrivileges,
} from "../../../lib/auth/tenantStore";
import {
  DEFAULT_TENANT_PRODUCT_FLAGS,
  MASTER_PRODUCT_FLAGS,
  parseProductFlags,
  type TenantProductFlags,
} from "../../../lib/auth/productAccess";
import {
  loadAllTenantProductFlags,
  loadTenantProductFlags,
  productAccessWritePrivileges,
  PRODUCT_ACCESS_SETUP_ERROR,
  setTenantProductAccess,
} from "../../../lib/auth/productAccessStore";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function serializeTenant(
  t: {
    id: string;
    name: string;
    slug: string | null;
    company_tag: string;
    active: boolean;
    displayLabel: string;
  },
  products: TenantProductFlags
) {
  return {
    id: t.id,
    name: t.name,
    slug: t.slug,
    companyTag: t.company_tag,
    active: t.active,
    displayLabel: t.displayLabel,
    products: products,
  };
}

function hasProductBody(body: Record<string, unknown>) {
  return body.products != null || body.allowedProducts != null || body.bi != null || body.crm != null || body.collections != null;
}

export async function GET() {
  const gated = await requireMasterSession();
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
        return serializeTenant(t, productMap[t.id] || { ...DEFAULT_TENANT_PRODUCT_FLAGS });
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
    return internalErrorResponse(e, "master-settings/tenants");
  }
}

export async function POST(request: Request) {
  const gated = await requireMasterSession();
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
    await writeAuditEvent({
      request: request,
      tenantId: tenant.id,
      actorUserId: gated.userId,
      actorUsername: gated.username,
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
    return NextResponse.json({ ok: true, tenant: serializeTenant(tenant, products) });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create tenant";
    if (msg.indexOf("TODO(backend)") < 0) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "master-settings/tenants");
  }
}

export async function PATCH(request: Request) {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated.response;
  try {
    const body = (await request.json().catch(function () {
      return {};
    })) as Record<string, unknown>;
    const tenantId = String(body.tenantId || "").trim();
    if (!tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
    const patchActive = typeof body.active === "boolean";
    const patchProducts = hasProductBody(body);
    if (!patchActive && !patchProducts) {
      return NextResponse.json({ error: "active or products is required" }, { status: 400 });
    }

    let tenant = null;
    if (patchActive) {
      tenant = await setManagedTenantActive(tenantId, !!body.active);
      await writeAuditEvent({
        request: request,
        tenantId: tenant.id,
        actorUserId: gated.userId,
        actorUsername: gated.username,
        action: AUDIT_ACTIONS.TENANT_ACTIVE_CHANGE,
        entityType: "tenant",
        entityId: tenant.id,
        summary: tenant.displayLabel + (body.active ? " reactivated" : " deactivated"),
        after: { active: tenant.active, companyTag: tenant.company_tag },
      });
    }

    let products = tenant ? await loadTenantProductFlags(tenant.id) : await loadTenantProductFlags(tenantId);
    if (patchProducts) {
      const previous = products;
      const next = parseProductFlags(body);
      products = await setTenantProductAccess(tenantId, next);
      if (!tenant) {
        const listed = await listManagedTenants();
        for (let i = 0; i < listed.length; i++) {
          if (listed[i].id === tenantId) {
            tenant = listed[i];
            break;
          }
        }
      }
      if (!tenant) return NextResponse.json({ error: "Tenant not found" }, { status: 400 });
      await writeAuditEvent({
        request: request,
        tenantId: tenant.id,
        actorUserId: gated.userId,
        actorUsername: gated.username,
        action: AUDIT_ACTIONS.TENANT_PRODUCT_ACCESS_CHANGE,
        entityType: "tenant_product_access",
        entityId: tenant.id,
        summary: "Updated product access for " + tenant.displayLabel,
        before: previous,
        after: products,
      });
    }

    if (!tenant) return NextResponse.json({ error: "Tenant not found" }, { status: 400 });
    return NextResponse.json({ ok: true, tenant: serializeTenant(tenant, products) });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update tenant";
    if (msg.indexOf("TODO(backend)") < 0) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "master-settings/tenants");
  }
}
