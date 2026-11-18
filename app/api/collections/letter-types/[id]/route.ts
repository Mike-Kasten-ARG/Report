import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromMaster, writeAuditEvent } from "../../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { requireCollectionsMaster } from "../../../../lib/collections/letterAuth";
import { isLetterTypeWriteError, parseLetterTypeWrite } from "../../../../lib/collections/letterTypes";
import {
  getLetterTypeMaster,
  letterTypeMasterJson,
  updateLetterTypeMaster,
} from "../../../../lib/collections/letterTypeStore";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientErrorStatus(message: string): number {
  if (/not found/i.test(message)) return 404;
  if (collectionsSetupHttpStatus(message) === 503) return 503;
  if (/required|must be|Choose|Paste|Select a tenant/i.test(message)) return 400;
  return 500;
}

type RouteCtx = { params: { id: string } };

/** Master: PATCH /api/collections/letter-types/:id — edit body text, name, or deactivate. */
export async function PATCH(request: Request, ctx: RouteCtx) {
  const gated = await requireCollectionsMaster();
  if (!gated.ok) return gated.response;
  const id = decodeURIComponent(String((ctx && ctx.params && ctx.params.id) || "")).trim();
  try {
    const existing = await getLetterTypeMaster(id);
    if (!existing) {
      return NextResponse.json({ ok: false, error: "Letter type not found." }, { status: 404 });
    }
    const body = await request.json().catch(function () {
      return {};
    });
    const parsed = parseLetterTypeWrite(body, { partial: true, existing: existing });
    if (isLetterTypeWriteError(parsed)) {
      return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    }
    const saved = await updateLetterTypeMaster(existing.id, parsed);
    const actor = auditActorFromMaster(gated);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_LETTER_TYPE_UPDATE,
      entityType: "collections-letter-type",
      entityId: saved.id,
      summary:
        (existing.active && !saved.active
          ? "Deactivated letter type "
          : !existing.active && saved.active
            ? "Reactivated letter type "
            : "Updated letter type ") + saved.name,
      before: letterTypeMasterJson(existing),
      after: letterTypeMasterJson(saved),
    });
    return NextResponse.json({ ok: true, type: letterTypeMasterJson(saved) });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Update failed";
    if (clientErrorStatus(message) === 503) {
      return NextResponse.json({ ok: false, error: message }, { status: 503 });
    }
    if (clientErrorStatus(message) === 400 || clientErrorStatus(message) === 404) {
      return NextResponse.json({ ok: false, error: message }, { status: clientErrorStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letter-types/id');
  }
}
