import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { exceptionCapabilitiesNote } from "../../../../lib/collections/exceptionWorkflow";
import { getExceptionWorkflowCaps, updateException } from "../../../../lib/collections/exceptionStore";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { collectionsHttpResponse } from "../../../../lib/collections/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";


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
  } catch (e: unknown) {
    return collectionsHttpResponse(e, 'collections/exceptions/id');
  }
}
