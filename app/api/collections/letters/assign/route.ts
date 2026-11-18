import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { saveLetterAssignment } from "../../../../lib/collections/letterAssign";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { isLetterSelectionError, parseLetterSelection } from "../../../../lib/collections/letterTypes";
import { listLetterTypeMasters } from "../../../../lib/collections/letterTypeStore";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";

/** Coder 2: POST { letterTypeId|key, invoiceIds, customerId? } → { ok, assignmentId? } */
export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const parsed = parseLetterSelection(body, await listLetterTypeMasters({ activeOnly: true }));
    if (isLetterSelectionError(parsed)) {
      return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    }
    const saved = await saveLetterAssignment({
      tenantId: scoped.tenant.tenantId,
      companyTag: scoped.companyTag,
      letterType: parsed.letterType,
      invoiceIds: parsed.invoiceIds,
      customerId: parsed.customerId,
      assignedBy: scoped.username || scoped.userId,
      assignedByUserId: scoped.userId,
      action: "assign",
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_LETTER_ASSIGN,
      entityType: "collections-letter",
      entityId: saved.assignmentId,
      summary:
        "Assigned " +
        parsed.letterType.name +
        " letter to " +
        parsed.invoiceIds.length +
        " invoice" +
        (parsed.invoiceIds.length === 1 ? "" : "s"),
      after: {
        assignmentId: saved.assignmentId,
        action: saved.action,
        letterTypeId: parsed.letterType.id,
        key: parsed.letterType.key,
        invoiceIds: parsed.invoiceIds,
        invoiceCount: parsed.invoiceIds.length,
        customerId: parsed.customerId,
        assignedBy: scoped.username || scoped.userId,
      },
    });
    return NextResponse.json({ ok: true, assignmentId: saved.assignmentId });
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Assign failed";
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ ok: false, error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ ok: false, error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letters/assign');
  }
}
