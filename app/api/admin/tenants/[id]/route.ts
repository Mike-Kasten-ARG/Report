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
import { probeTagKeyedFootprint } from "../../../../lib/auth/tenantUpdate";
import { TAG_LOCKED_REASON } from "../../../../lib/tenants/tagKeyedTables";
import {
  TENANT_SLUG_TAKEN,
  TENANT_TAG_HAS_DATA,
  TENANT_TAG_TAKEN,
} from "../../../../lib/auth/tenantMaster";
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
    let tagEditable = true;
    let tagLockedReason: string | null = null;
    try {
      const footprint = await probeTagKeyedFootprint(tenant.company_tag);
      tagEditable = footprint.empty;
      tagLockedReason = footprint.empty ? null : TAG_LOCKED_REASON;
    } catch {
      tagEditable = false;
      tagLockedReason = TAG_LOCKED_REASON;
    }
    return NextResponse.json({
      tenant: serializeAdminTenant(
        {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          company_tag: tenant.company_tag,
          active: tenant.active,
          displayLabel: tenant.displayLabel,
          tagEditable: tagEditable,
          tagLockedReason: tagLockedReason,
        },
        products
      ),
      canWrite: !!(priv.canInsert && priv.canUpdate),
      canWriteProducts: !!(productPriv.canInsert && productPriv.canUpdate),
      masterProducts: MASTER_PRODUCT_FLAGS,
      masterProductsLocked: true,
      productAccessSetupError:
        productPriv.canInsert && productPriv.canUpdate ? null : PRODUCT_ACCESS_SETUP_ERROR,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load tenant" }, { status: 500 });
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

    if (patch.name != null || patch.slug != null || patch.companyTag != null) {
      tenant = await updateManagedTenant(
        tenantId,
        { name: patch.name, slug: patch.slug, companyTag: patch.companyTag },
        { actorUserId: actor.actorId, actorUsername: actor.actorLabel }
      );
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
    const status =
      msg.indexOf("TODO(backend)") >= 0
        ? 500
        : msg === "Tenant not found"
          ? 404
          : msg === TENANT_TAG_TAKEN || msg === TENANT_SLUG_TAKEN || msg.indexOf("already exists") >= 0
            ? 409
            : msg === TENANT_TAG_HAS_DATA
              ? 400
              : 400;
    return NextResponse.json({ error: msg }, { status: status });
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
    const status =
      msg === TENANT_ALREADY_DELETED || msg === "Tenant not found"
        ? 404
        : msg === TENANT_CONFIRM_MISMATCH || msg === TENANT_CONFIRM_REQUIRED || msg.indexOf("last active") >= 0
          ? 400
          : msg.indexOf("TODO(backend)") >= 0
            ? 500
            : 400;
    return NextResponse.json({ error: msg }, { status: status });
  }
}
