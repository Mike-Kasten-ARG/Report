import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { askSavedTenantIds, askSavedWriteTenantId, requireAskSavedSession } from "../../../lib/askSaved/session";
import { createSavedPrompt, listSavedPrompts } from "../../../lib/askSaved";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const items = await listSavedPrompts(
      askSavedTenantIds(scoped.scope, scoped.tenant.tenantId),
      scoped.tenant.userId
    );
    return NextResponse.json({ prompts: items });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to list saved prompts";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "ask/saved");
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await createSavedPrompt({
      tenantId: askSavedWriteTenantId(scoped.scope, scoped.tenant.tenantId),
      userId: scoped.tenant.userId,
      name: body && body.name,
      prompt: body && body.prompt,
      mode: body && body.mode,
      pinned: body && body.pinned,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.ASK_SAVED_CREATE,
      entityType: "ask_saved_prompt",
      entityId: saved.id,
      summary: "Saved Ask Mike prompt " + saved.name,
      after: { id: saved.id, name: saved.name, mode: saved.mode, pinned: saved.pinned },
    });
    return NextResponse.json({ prompt: saved });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to save prompt";
    if (msg === "Select a tenant" || /required/i.test(msg) || /full/i.test(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "ask/saved");
  }
}
