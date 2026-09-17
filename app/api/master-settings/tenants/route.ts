import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import {
  createManagedTenant,
  listManagedTenants,
  listUnmappedNteCompanyTags,
  setManagedTenantActive,
  tenantsWritePrivileges,
} from "../../../lib/auth/tenantStore";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function serializeTenant(t: {
  id: string;
  name: string;
  slug: string | null;
  company_tag: string;
  active: boolean;
  displayLabel: string;
}) {
  return {
    id: t.id,
    name: t.name,
    slug: t.slug,
    companyTag: t.company_tag,
    active: t.active,
    displayLabel: t.displayLabel,
  };
}

export async function GET() {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated.response;
  try {
    const [tenants, unmapped, priv] = await Promise.all([
      listManagedTenants(),
      listUnmappedNteCompanyTags(),
      tenantsWritePrivileges(),
    ]);
    return NextResponse.json({
      tenants: tenants.map(serializeTenant),
      unmappedNteTags: unmapped,
      canWrite: !!(priv.canInsert && priv.canUpdate),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list tenants" }, { status: 500 });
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
      },
    });
    return NextResponse.json({ ok: true, tenant: serializeTenant(tenant) });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create tenant";
    const status = msg.indexOf("TODO(backend)") >= 0 ? 500 : 400;
    return NextResponse.json({ error: msg }, { status: status });
  }
}

export async function PATCH(request: Request) {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const tenantId = String(body.tenantId || "").trim();
    if (!tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
    if (typeof body.active !== "boolean") {
      return NextResponse.json({ error: "active is required" }, { status: 400 });
    }
    const tenant = await setManagedTenantActive(tenantId, body.active);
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
    return NextResponse.json({ ok: true, tenant: serializeTenant(tenant) });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update tenant";
    const status = msg.indexOf("TODO(backend)") >= 0 ? 500 : 400;
    return NextResponse.json({ error: msg }, { status: status });
  }
}
