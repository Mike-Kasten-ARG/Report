import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { FOLLOW_UP_AT_FIELD } from "../../../../lib/collections/promiseModel";
import { updatePromise } from "../../../../lib/collections/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientError(msg: string) {
  return /required|followUpAt|amount|Select a tenant/i.test(msg);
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
      followUpAt: body && (body.followUpAt || body.follow_up_at),
      invoiceIds: body && (body.invoiceIds || body.invoice_ids),
      invoiceNum: body && (body.invoiceNum || body.invoice_num || body.invoice),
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
    return NextResponse.json({ promise: saved, field: FOLLOW_UP_AT_FIELD });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update promise";
    if (clientError(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
  }
}
