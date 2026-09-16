import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { saveLetterAssignment } from "../../../../lib/collections/letterAssign";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { isLetterSelectionError, parseLetterSelection } from "../../../../lib/collections/letterTypes";

export const dynamic = "force-dynamic";

/** Coder 2: POST { letterTypeId|key, invoiceIds, customerId? } → { ok, assignmentId? } */
export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const parsed = parseLetterSelection(body);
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
        letterTypeId: parsed.letterType.id,
        key: parsed.letterType.key,
        invoiceCount: parsed.invoiceIds.length,
        customerId: parsed.customerId,
      },
    });
    return NextResponse.json({ ok: true, assignmentId: saved.assignmentId });
  } catch (e: any) {
    return NextResponse.json(
      { ok: false, error: e && e.message ? e.message : "Assign failed" },
      { status: 500 }
    );
  }
}
