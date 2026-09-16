import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import { createNote, listNotes } from "../../../lib/collections/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientError(msg: string) {
  return /required|customerId|too long|Select a tenant/i.test(msg);
}

export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const notes = await listNotes(scoped.tenant.tenantId, {
      customerId: searchParams.get("customerId") || searchParams.get("customer"),
      invoiceNum: searchParams.get("invoiceNum") || searchParams.get("invoice"),
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 200,
    });
    return NextResponse.json({ notes: notes });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load notes";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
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
      body: body && (body.body || body.text || body.note),
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_NOTE_CREATE,
      entityType: "collection_note",
      entityId: saved.id,
      summary: "Added call note for " + saved.customerName,
      after: { id: saved.id, customerId: saved.customerId, invoiceNum: saved.invoiceNum },
    });
    return NextResponse.json({ note: saved });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to add note";
    if (clientError(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
