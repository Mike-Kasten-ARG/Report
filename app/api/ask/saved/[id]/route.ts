import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { askSavedTenantIds, requireAskSavedSession } from "../../../../lib/askSaved/session";
import { ASK_SAVED_LIST_MAX, deleteSavedPrompt, getSavedPrompt, updateSavedPrompt } from "../../../../lib/askSaved";
import { ASK_SAVED_SETUP_PUBLIC } from "../../../../lib/askSaved/store";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../../lib/http/curatedRouteError";

const ASK_SAVED_CLIENT_400 = new Set([
  "Select a tenant",
  "Prompt text is required",
  "Sign in is required to save Ask Mike prompts",
  "Saved list is full (" + ASK_SAVED_LIST_MAX + "). Delete one before saving another.",
]);
const ASK_SAVED_CLIENT_404 = new Set(["Saved prompt not found"]);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const saved = await getSavedPrompt(
      askSavedTenantIds(scoped.scope, scoped.tenant.tenantId),
      scoped.tenant.userId,
      ctx.params.id
    );
    if (!saved) return NextResponse.json({ error: "Saved prompt not found" }, { status: 404 });
    return NextResponse.json({ prompt: saved });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "ask/saved/id", {
      client400: ASK_SAVED_CLIENT_400,
      client404: ASK_SAVED_CLIENT_404,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: ASK_SAVED_SETUP_PUBLIC,
    });
  }
}

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await updateSavedPrompt({
      tenantId: askSavedTenantIds(scoped.scope, scoped.tenant.tenantId),
      userId: scoped.tenant.userId,
      id: ctx.params.id,
      name: body && Object.prototype.hasOwnProperty.call(body, "name") ? body.name : undefined,
      prompt: body && Object.prototype.hasOwnProperty.call(body, "prompt") ? body.prompt : undefined,
      mode: body && Object.prototype.hasOwnProperty.call(body, "mode") ? body.mode : undefined,
      pinned: body && Object.prototype.hasOwnProperty.call(body, "pinned") ? body.pinned : undefined,
      lastUsed: body && body.lastUsed === true,
    });
    if (!saved) return NextResponse.json({ error: "Saved prompt not found" }, { status: 404 });
    if (body && body.lastUsed === true && Object.keys(body).length === 1) {
      return NextResponse.json({ prompt: saved });
    }
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.ASK_SAVED_UPDATE,
      entityType: "ask_saved_prompt",
      entityId: saved.id,
      summary: "Updated Ask Mike prompt " + saved.name,
      after: { id: saved.id, name: saved.name, mode: saved.mode, pinned: saved.pinned },
    });
    return NextResponse.json({ prompt: saved });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "ask/saved/id", {
      client400: ASK_SAVED_CLIENT_400,
      client404: ASK_SAVED_CLIENT_404,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: ASK_SAVED_SETUP_PUBLIC,
    });
  }
}

export async function DELETE(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const tenantIds = askSavedTenantIds(scoped.scope, scoped.tenant.tenantId);
    const existing = await deleteSavedPrompt(tenantIds, scoped.tenant.userId, ctx.params.id);
    if (!existing) return NextResponse.json({ error: "Saved prompt not found" }, { status: 404 });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.ASK_SAVED_DELETE,
      entityType: "ask_saved_prompt",
      entityId: ctx.params.id,
      summary: "Deleted Ask Mike prompt " + ((existing && existing.name) || ctx.params.id),
      before: existing ? { id: existing.id, name: existing.name, mode: existing.mode } : { id: ctx.params.id },
    });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return curatedRouteErrorResponse(e, "ask/saved/id", {
      client400: ASK_SAVED_CLIENT_400,
      client404: ASK_SAVED_CLIENT_404,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: ASK_SAVED_SETUP_PUBLIC,
    });
  }
}
