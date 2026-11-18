import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { exceptionCapabilitiesNote } from "../../../../lib/collections/exceptionWorkflow";
import { getExceptionWorkflowCaps, updateException } from "../../../../lib/collections/exceptionStore";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientError(msg: string) {
  return /required|too long|amount|customerId|exceptionType|Select a tenant/i.test(msg);
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await updateException({
      tenantId: scoped.tenant.tenantId,
      id: params.id,
      updatedBy: scoped.username,
      exceptionType: body && (body.exceptionType || body.exception_type || body.type),
      status: body && body.status,
      reason: body && (body.reason || body.body),
      notes: body && (body.notes || body.detail || body.details),
      amount: body && body.amount,
      invoiceIds: body && (body.invoiceIds || body.invoice_ids),
      invoiceNum: body && (body.invoiceNum || body.invoice_num || body.invoice),
      clear: body && (body.clear || body.resolved || body.resolve),
    });
    if (!saved) {
      return NextResponse.json({ error: "Exception not found" }, { status: 404 });
    }
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_EXCEPTION_UPDATE,
      entityType: "collection_exception",
      entityId: saved.id,
      summary: "Updated " + saved.exceptionType + " exception for " + saved.customerName,
      after: saved,
    });
    const capabilities = await getExceptionWorkflowCaps();
    return NextResponse.json({
      exception: saved,
      capabilities: capabilities,
      setupNote: exceptionCapabilitiesNote(capabilities),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update exception";
    if (clientError(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/exceptions/id');
  }
}
