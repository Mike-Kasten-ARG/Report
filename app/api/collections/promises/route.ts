import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { requireCollectionsTenant, requireCollectionsTenantScope } from "../../../lib/collections/letterAuth";
import { FOLLOW_UP_AT_FIELD } from "../../../lib/collections/promiseModel";
import { capabilitiesNote, PROMISED_AT_FIELD } from "../../../lib/collections/ptpWorkflow";
import { brokenPtpRows } from "../../../lib/collections/ptpContract";
import { createPromise, getPromiseWorkflowCaps, listNotes, listPromises } from "../../../lib/collections/store";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function boolParam(value: string | null): boolean {
  const raw = String(value || "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

function clientError(msg: string) {
  return /required|followUpAt|promisedAt|amount|payment|paidAmount|customerId|Select a tenant/i.test(msg);
}

export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const customerId = searchParams.get("customerId") || searchParams.get("customer");
    const promises = await listPromises(scoped.scope.tenantIds, {
      customerId: customerId,
      invoiceNum: searchParams.get("invoiceNum") || searchParams.get("invoice"),
      status: searchParams.get("status"),
      broken: boolParam(searchParams.get("broken")),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 200,
    });
    const capabilities = await getPromiseWorkflowCaps();
    const history = customerId
      ? await listNotes(scoped.scope.tenantIds, {
          customerId: customerId,
          noteType: "promise_note",
          limit: 200,
        })
      : [];
    return demoJson({
      field: FOLLOW_UP_AT_FIELD,
      promisedAtField: PROMISED_AT_FIELD,
      capabilities: capabilities,
      setupNote: capabilitiesNote(capabilities),
      promises: promises,
      brokenPromises: brokenPtpRows(promises),
      history: history,
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load promises";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/promises');
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await createPromise({
      tenantId: scoped.tenant.tenantId,
      createdBy: scoped.username,
      customerId: body && (body.customerId || body.customer_id || body.custNum),
      customerName: body && (body.customerName || body.customer_name || body.customer),
      invoiceNum: body && (body.invoiceNum || body.invoice_num || body.invoice),
      invoiceIds: body && (body.invoiceIds || body.invoice_ids),
      amount: body && body.amount,
      followUpAt: body && (body.followUpAt || body.follow_up_at || body.nextFollowUpAt || body.next_follow_up_at),
      promisedAt: body && (body.promisedAt || body.promised_at || body.promisedDate || body.promised_date),
      status: body && body.status,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.COLLECTIONS_PROMISE_CREATE,
      entityType: "collection_promise",
      entityId: saved.id,
      summary:
        "Logged promise-to-pay for " +
        saved.customerName +
        " (promised " +
        saved.promisedAt +
        ", follow-up " +
        saved.followUpAt +
        ")",
      after: saved,
    });
    const capabilities = await getPromiseWorkflowCaps();
    return demoJson({
      promise: saved,
      field: FOLLOW_UP_AT_FIELD,
      promisedAtField: PROMISED_AT_FIELD,
      capabilities: capabilities,
      setupNote: capabilitiesNote(capabilities),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to log promise";
    if (clientError(msg)) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/promises');
  }
}
