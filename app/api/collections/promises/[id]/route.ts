import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { FOLLOW_UP_AT_FIELD } from "../../../../lib/collections/promiseModel";
import { capabilitiesNote, PROMISED_AT_FIELD } from "../../../../lib/collections/ptpWorkflow";
import { getPromiseWorkflowCaps, updatePromise } from "../../../../lib/collections/store";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientError(msg: string) {
  return /required|followUpAt|promisedAt|amount|payment|paidAmount|cancelled|Select a tenant/i.test(msg);
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await updatePromise({
      tenantId: scoped.tenant.tenantId,
      id: params.id,
      status: body && body.status,
      amount: body && body.amount,
      followUpAt: body && (body.followUpAt || body.follow_up_at || body.nextFollowUpAt || body.next_follow_up_at),
      promisedAt: body && (body.promisedAt || body.promised_at || body.promisedDate || body.promised_date),
      invoiceIds: body && (body.invoiceIds || body.invoice_ids),
      invoiceNum: body && (body.invoiceNum || body.invoice_num || body.invoice),
      paidAmount: body && (body.paidAmount || body.paid_amount),
      payment: body && (body.payment || body.partialAmount || body.partial_amount),
    });
    if (!saved) {
      return NextResponse.json({ error: "Promise not found" }, { status: 404 });
    }
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_PROMISE_UPDATE,
      entityType: "collection_promise",
      entityId: saved.id,
      summary: "Updated promise-to-pay for " + saved.customerName,
      after: saved,
    });
    const capabilities = await getPromiseWorkflowCaps();
    return NextResponse.json({
      promise: saved,
      field: FOLLOW_UP_AT_FIELD,
      promisedAtField: PROMISED_AT_FIELD,
      capabilities: capabilities,
      setupNote: capabilitiesNote(capabilities),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update promise";
    if (clientError(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/promises/id');
  }
}
