import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromMaster, writeAuditEvent } from "../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { requireCollectionsMaster } from "../../../lib/collections/letterAuth";
import {
  isLetterTypeWriteError,
  parseLetterTypeWrite,
  wantsAllLetterTypes,
} from "../../../lib/collections/letterTypes";
import {
  createLetterTypeMaster,
  letterTypeDbSetupError,
  letterTypeMasterJson,
  listLetterTypeMasters,
} from "../../../lib/collections/letterTypeStore";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientErrorStatus(message: string): number {
  if (/not found/i.test(message)) return 404;
  if (collectionsSetupHttpStatus(message) === 503) return 503;
  if (/required|must be|Choose|Paste|Select a tenant/i.test(message)) return 400;
  return 500;
}

/** Coder 2/4: GET /api/collections/letter-types → active [{ id, name, key, body, ... }]. ?all=1 includes inactive. */
export async function GET(request: Request) {
  const gated = await requireCollectionsMaster();
  if (!gated.ok) return gated.response;
  try {
    const { searchParams } = new URL(request.url);
    const includeAll = wantsAllLetterTypes(searchParams);
    const rows = await listLetterTypeMasters({ activeOnly: !includeAll });
    return NextResponse.json(
      rows.map(function (row) {
        return letterTypeMasterJson(row);
      }),
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const message = letterTypeDbSetupError(e);
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letter-types');
  }
}

/** Master: POST { name, key?, subject, greeting, body|paragraphs, closing, active? } */
export async function POST(request: Request) {
  const gated = await requireCollectionsMaster();
  if (!gated.ok) return gated.response;
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const parsed = parseLetterTypeWrite(body);
    if (isLetterTypeWriteError(parsed)) {
      return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    }
    const saved = await createLetterTypeMaster(parsed);
    const actor = auditActorFromMaster(gated);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_LETTER_TYPE_CREATE,
      entityType: "collections-letter-type",
      entityId: saved.id,
      summary: "Created letter type " + saved.name,
      after: letterTypeMasterJson(saved),
    });
    return NextResponse.json({ ok: true, type: letterTypeMasterJson(saved) });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Create failed";
    if (clientErrorStatus(message) === 503) {
      return NextResponse.json({ ok: false, error: message }, { status: 503 });
    }
    if (clientErrorStatus(message) === 400 || clientErrorStatus(message) === 404) {
      return NextResponse.json({ ok: false, error: message }, { status: clientErrorStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letter-types');
  }
}
