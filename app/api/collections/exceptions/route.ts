import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { openExceptionRows } from "../../../lib/collections/exceptionContract";
import { exceptionCapabilitiesNote } from "../../../lib/collections/exceptionWorkflow";
import {
  createException,
  getExceptionWorkflowCaps,
  listExceptions,
} from "../../../lib/collections/exceptionStore";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function boolParam(value: string | null): boolean {
  const raw = String(value || "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "active";
}

function clientError(msg: string) {
  return /required|too long|amount|customerId|exceptionType|Select a tenant/i.test(msg);
}

export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const customerId = searchParams.get("customerId") || searchParams.get("customer");
    const exceptions = await listExceptions(scoped.tenant.tenantId, {
      customerId: customerId,
      invoiceNum: searchParams.get("invoiceNum") || searchParams.get("invoice"),
      exceptionType: searchParams.get("type") || searchParams.get("exceptionType") || searchParams.get("exception_type"),
      status: searchParams.get("status"),
      active: boolParam(searchParams.get("active")) || boolParam(searchParams.get("open")),
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 200,
    });
    const capabilities = await getExceptionWorkflowCaps();
    return demoJson({
      exceptions: exceptions,
      openExceptions: openExceptionRows(exceptions),
      capabilities: capabilities,
      setupNote: exceptionCapabilitiesNote(capabilities),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load exceptions";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/exceptions');
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await createException({
      tenantId: scoped.tenant.tenantId,
      createdBy: scoped.username,
      customerId: body && (body.customerId || body.customer_id || body.custNum),
      customerName: body && (body.customerName || body.customer_name || body.customer),
      invoiceNum: body && (body.invoiceNum || body.invoice_num || body.invoice),
      invoiceIds: body && (body.invoiceIds || body.invoice_ids),
      exceptionType: body && (body.exceptionType || body.exception_type || body.type),
      status: body && body.status,
      reason: body && (body.reason || body.body || body.note),
      notes: body && (body.notes || body.detail || body.details),
      amount: body && body.amount,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_EXCEPTION_CREATE,
      entityType: "collection_exception",
      entityId: saved.id,
      summary: "Opened " + saved.exceptionType + " exception for " + saved.customerName,
      after: saved,
    });
    const capabilities = await getExceptionWorkflowCaps();
    return demoJson({
      exception: saved,
      capabilities: capabilities,
      setupNote: exceptionCapabilitiesNote(capabilities),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create exception";
    if (clientError(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/exceptions');
  }
}
