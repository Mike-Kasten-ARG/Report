import { NextResponse } from "next/server";
import { askMikeAdminActor } from "../../../../lib/auth/askMikeAdmin";
import { requireAskMikeAdminApi } from "../../../../lib/auth/askMikeAdminGate";
import { parseAdminTenantPatch, serializeAdminTenant } from "../../../../lib/auth/adminTenants";
import {
  getManagedTenant,
  setManagedTenantActive,
  tenantsWritePrivileges,
  updateManagedTenant,
} from "../../../../lib/auth/tenantStore";
import {
  TENANT_ALREADY_DELETED,
  TENANT_CONFIRM_MISMATCH,
  TENANT_CONFIRM_REQUIRED,
  deleteManagedTenant,
  parseTenantDeleteConfirm,
} from "../../../../lib/auth/tenantDelete";
import { MASTER_PRODUCT_FLAGS } from "../../../../lib/auth/productAccess";
import {
  loadTenantProductFlags,
  productAccessWritePrivileges,
  PRODUCT_ACCESS_SETUP_ERROR,
  setTenantProductAccess,
} from "../../../../lib/auth/productAccessStore";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../lib/audit";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function tenantIdFromParams(params: { id?: string }) {
  return String(params && params.id ? params.id : "").trim();
}

export async function GET(
  _request: Request,
  context: { params: { id: string } }
) {
  const gated = await requireAskMikeAdminApi();
  if (!gated.ok) return gated.response;
  const tenantId = tenantIdFromParams(context.params);
  if (!tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  try {
    const [tenant, priv, productPriv, products] = await Promise.all([
      getManagedTenant(tenantId),
      tenantsWritePrivileges(),
      productAccessWritePrivileges(),
      loadTenantProductFlags(tenantId),
    ]);
    if (!tenant) return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    return NextResponse.json({
      tenant: serializeAdminTenant(tenant, products),
      canWrite: !!(priv.canInsert && priv.canUpdate),
      canWriteProducts: !!(productPriv.canInsert && productPriv.canUpdate),
      masterProducts: MASTER_PRODUCT_FLAGS,
      masterProductsLocked: true,
      productAccessSetupError:
        productPriv.canInsert && productPriv.canUpdate ? null : PRODUCT_ACCESS_SETUP_ERROR,
    });
  } catch (e: any) {
    return internalErrorResponse(e, "admin/tenants/id");
  }
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const gated = await requireAskMikeAdminApi();
  if (!gated.ok) return gated.response;
  const tenantId = tenantIdFromParams(context.params);
  if (!tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  try {
    const body = (await request.json().catch(function () {
      return {};
    })) as Record<string, unknown>;
    const patch = parseAdminTenantPatch(body);
    const actor = askMikeAdminActor({ userId: gated.userId, username: gated.username, isMaster: true });
    let tenant = await getManagedTenant(tenantId);
    if (!tenant) return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    let products = await loadTenantProductFlags(tenant.id);

    if (patch.name != null) {
      const previousName = tenant.name;
      tenant = await updateManagedTenant(tenantId, { name: patch.name });
      await writeAuditEvent({
        request: request,
        tenantId: tenant.id,
        actorUserId: actor.actorId,
        actorUsername: actor.actorLabel,
        action: AUDIT_ACTIONS.TENANT_UPDATE,
        entityType: "tenant",
        entityId: tenant.id,
        summary: "Updated tenant name " + previousName + " → " + tenant.displayLabel,
        before: { name: previousName },
        after: { name: tenant.name, companyTag: tenant.company_tag },
      });
    }

    if (typeof patch.active === "boolean") {
      tenant = await setManagedTenantActive(tenantId, patch.active);
      await writeAuditEvent({
        request: request,
        tenantId: tenant.id,
        actorUserId: actor.actorId,
        actorUsername: actor.actorLabel,
        action: AUDIT_ACTIONS.TENANT_ACTIVE_CHANGE,
        entityType: "tenant",
        entityId: tenant.id,
        summary: tenant.displayLabel + (patch.active ? " reactivated" : " deactivated"),
        after: { active: tenant.active, companyTag: tenant.company_tag },
      });
    }

    if (patch.products) {
      const previous = products;
      products = await setTenantProductAccess(tenantId, patch.products);
      await writeAuditEvent({
        request: request,
        tenantId: tenant.id,
        actorUserId: actor.actorId,
        actorUsername: actor.actorLabel,
        action: AUDIT_ACTIONS.TENANT_PRODUCT_ACCESS_CHANGE,
        entityType: "tenant_product_access",
        entityId: tenant.id,
        summary: "Updated product access for " + tenant.displayLabel,
        before: previous,
        after: products,
      });
    }

    return NextResponse.json({ ok: true, tenant: serializeAdminTenant(tenant, products) });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update tenant";
    if ((msg.indexOf("TODO(backend)") >= 0 ? 500 : msg === "Tenant not found" ? 404 : 400) === 400 || (msg.indexOf("TODO(backend)") >= 0 ? 500 : msg === "Tenant not found" ? 404 : 400) === 404) {
      return NextResponse.json({ error: msg }, { status: (msg.indexOf("TODO(backend)") >= 0 ? 500 : msg === "Tenant not found" ? 404 : 400) });
    }
    return internalErrorResponse(e, "admin/tenants/id");
  }
}

export async function DELETE(
  request: Request,
  context: { params: { id: string } }
) {
  const gated = await requireAskMikeAdminApi();
  if (!gated.ok) return gated.response;
  const tenantId = tenantIdFromParams(context.params);
  if (!tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  try {
    const body = (await request.json().catch(function () {
      return {};
    })) as Record<string, unknown>;
    const confirmId = parseTenantDeleteConfirm(body);
    const actor = askMikeAdminActor({ userId: gated.userId, username: gated.username, isMaster: true });
    const deleted = await deleteManagedTenant({
      tenantId: tenantId,
      confirmId: confirmId,
      actorUserId: actor.actorId,
      actorUsername: actor.actorLabel,
    });
    return NextResponse.json({
      ok: true,
      tenant: serializeAdminTenant(deleted.tenant),
      counts: deleted.counts,
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to delete tenant";
    if (msg === TENANT_ALREADY_DELETED || msg === "Tenant not found") {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    if (msg === TENANT_CONFIRM_MISMATCH || msg === TENANT_CONFIRM_REQUIRED || msg.indexOf("last active") >= 0) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (msg.indexOf("TODO(backend)") < 0) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "admin/tenants/id");
  }
}
