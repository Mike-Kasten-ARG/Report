import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { askSavedTenantIds, askSavedWriteTenantId, requireAskSavedSession } from "../../../lib/askSaved/session";
import { ASK_SAVED_LIST_MAX, createSavedPrompt, listSavedPrompts } from "../../../lib/askSaved";
import { ASK_SAVED_SETUP_PUBLIC } from "../../../lib/askSaved/store";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup } from "../../../lib/http/curatedRouteError";

const ASK_SAVED_CLIENT_400 = new Set([
  "Select a tenant",
  "Prompt text is required",
  "Sign in is required to save Ask Mike prompts",
  "Saved list is full (" + ASK_SAVED_LIST_MAX + "). Delete one before saving another.",
]);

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
    return curatedRouteErrorResponse(e, "ask/saved", {
      client400: ASK_SAVED_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: ASK_SAVED_SETUP_PUBLIC,
    });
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
    return curatedRouteErrorResponse(e, "ask/saved", {
      client400: ASK_SAVED_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: ASK_SAVED_SETUP_PUBLIC,
    });
  }
}
