import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { tenantDisplayLabel } from "../../../../lib/auth/tenantFilter";
import { emptyMapping } from "../../../../lib/glStatement";
import { parseStatementLayoutKind } from "../../../../lib/glStatementLayout";
import {
  activateStatementLayout,
  deleteStatementLayout,
  listStatementLayouts,
  loadActiveStatementLayout,
  loadStatementLayout,
  saveActiveStatementLayout,
  saveStatementLayout,
} from "../../../../lib/glStatement/store";

export const dynamic = "force-dynamic";

function customerFrom(tenant: { tenantId: string; tenantName?: string; tenantCompanyTag?: string } | null) {
  if (!tenant || !tenant.tenantId) return null;
  const companyTag = String(tenant.tenantCompanyTag || "").trim();
  const name = String(tenant.tenantName || "").trim();
  return {
    tenantId: tenant.tenantId,
    name: name,
    companyTag: companyTag,
    displayLabel: tenantDisplayLabel({ name: name, companyTag: companyTag }),
  };
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant && scoped.tenant.tenantId;
    if (!tenantId) return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
    const url = new URL(request.url);
    const kind = parseStatementLayoutKind(url.searchParams.get("kind"));
    const id = String(url.searchParams.get("id") || "").trim();
    const customer = customerFrom(scoped.tenant);
    if (id) {
      const saved = await loadStatementLayout(tenantId, id);
      if (!saved || saved.kind !== kind) {
        return NextResponse.json({ error: "Layout not found for this customer" }, { status: 404 });
      }
      return NextResponse.json({ customer: customer, kind: kind, layout: saved });
    }
    const layouts = await listStatementLayouts(tenantId, kind);
    const active = await loadActiveStatementLayout(tenantId, kind);
    return NextResponse.json({
      customer: customer,
      kind: kind,
      active: active,
      layouts: layouts,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load layout" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant && scoped.tenant.tenantId;
    if (!tenantId) return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
    const body = await request.json();
    const kind = parseStatementLayoutKind(body && body.kind);
    const hasDefinition = !!(body && body.definition);
    const saved = hasDefinition
      ? await saveStatementLayout({
          tenantId: tenantId,
          kind: kind,
          name: String((body && body.name) || ""),
          mapping: (body && body.mapping) || emptyMapping(),
          definition: body.definition,
          id: body && body.id ? String(body.id) : null,
          activate: body && body.activate === false ? false : true,
        })
      : await saveActiveStatementLayout({
          tenantId: tenantId,
          kind: kind,
          name: String((body && body.name) || ""),
          mapping: (body && body.mapping) || emptyMapping(),
        });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.GL_STATEMENT_LAYOUT_SAVE,
      entityType: "gl_statement_layout",
      entityId: saved.id,
      summary: "Saved " + saved.name + " (" + saved.kind + ") for this customer",
      after: { id: saved.id, kind: saved.kind, name: saved.name, isActive: saved.isActive },
    });
    return NextResponse.json(saved);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to save layout" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant && scoped.tenant.tenantId;
    if (!tenantId) return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
    const body = await request.json().catch(function () {
      return {};
    });
    const id = String((body && body.id) || "").trim();
    if (!id) return NextResponse.json({ error: "Layout id is required" }, { status: 400 });
    const saved = await activateStatementLayout(tenantId, id);
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.GL_STATEMENT_LAYOUT_SAVE,
      entityType: "gl_statement_layout",
      entityId: saved.id,
      summary: "Activated " + saved.name + " (" + saved.kind + ") for this customer",
      after: { id: saved.id, kind: saved.kind, name: saved.name, isActive: true },
    });
    return NextResponse.json(saved);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to activate layout" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const tenantId = scoped.tenant && scoped.tenant.tenantId;
    if (!tenantId) return NextResponse.json({ error: "Select a tenant" }, { status: 400 });
    const id = String(new URL(request.url).searchParams.get("id") || "").trim();
    if (!id) return NextResponse.json({ error: "Layout id is required" }, { status: 400 });
    const result = await deleteStatementLayout(tenantId, id);
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.GL_STATEMENT_LAYOUT_SAVE,
      entityType: "gl_statement_layout",
      entityId: id,
      summary: "Deleted statement layout for this customer",
      after: result,
    });
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to delete layout" }, { status: 500 });
  }
}
