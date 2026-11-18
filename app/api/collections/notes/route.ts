import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { requireCollectionsTenant, requireCollectionsTenantScope } from "../../../lib/collections/letterAuth";
import { noteTypeAuditLabel } from "../../../lib/collections/noteModel";
import { createNote, listNotes } from "../../../lib/collections/store";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientError(msg: string) {
  return /required|customerId|too long|Select a tenant|promiseId/i.test(msg);
}

export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const notes = await listNotes(scoped.scope.tenantIds, {
      customerId: searchParams.get("customerId") || searchParams.get("customer"),
      invoiceNum: searchParams.get("invoiceNum") || searchParams.get("invoice"),
      noteType: searchParams.get("type") || searchParams.get("noteType") || searchParams.get("note_type"),
      promiseId: searchParams.get("promiseId") || searchParams.get("promise_id") || searchParams.get("ptp"),
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 200,
    });
    return demoJson({ notes: notes });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load notes";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/notes');
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await createNote({
      tenantId: scoped.tenant.tenantId,
      createdBy: scoped.username,
      customerId: body && (body.customerId || body.customer_id || body.custNum),
      customerName: body && (body.customerName || body.customer_name || body.customer),
      invoiceNum: body && (body.invoiceNum || body.invoice_num || body.invoice),
      invoiceIds: body && (body.invoiceIds || body.invoice_ids),
      noteType: body && (body.noteType || body.note_type || body.type),
      promiseId: body && (body.promiseId || body.promise_id || body.ptpId || body.ptp),
      body: body && (body.body || body.text || body.note),
    });
    const actor = auditActorFromTenant(scoped.tenant);
    const kind = noteTypeAuditLabel(saved.noteType);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_NOTE_CREATE,
      entityType: "collection_note",
      entityId: saved.id,
      summary: "Added " + kind + " for " + saved.customerName,
      after: {
        id: saved.id,
        customerId: saved.customerId,
        invoiceNum: saved.invoiceNum,
        invoiceIds: saved.invoiceIds,
        noteType: saved.noteType,
        promiseId: saved.promiseId,
      },
    });
    return demoJson({ note: saved });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to add note";
    if (clientError(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/notes');
  }
}
