import { NextResponse } from "next/server";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import { FOLLOW_UP_AT_FIELD } from "../../../lib/collections/promiseModel";
import { capabilitiesNote, PROMISED_AT_FIELD } from "../../../lib/collections/ptpWorkflow";
import { loadCustomerContext } from "../../../lib/collections/store";
import { demoJson } from "../../../lib/demo/session";
import { collectionsHttpResponse } from "../../../lib/collections/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const customerId = String(searchParams.get("customerId") || searchParams.get("customer") || "").trim();
    if (!customerId) {
      return NextResponse.json({ error: "customerId is required" }, { status: 400 });
    }
    const data = await loadCustomerContext(scoped.tenant.tenantId, customerId);
    return demoJson({
      field: FOLLOW_UP_AT_FIELD,
      promisedAtField: PROMISED_AT_FIELD,
      capabilities: data.capabilities,
      setupNote: capabilitiesNote(data.capabilities),
      customerId: data.customerId,
      promises: data.promises,
      notes: data.notes,
      brokenPromises: data.brokenPromises,
      brokenPromiseCount: data.brokenPromiseCount,
      openPromiseCount: data.openPromiseCount,
      pauseChase: data.pauseChase,
      exceptions: data.exceptions,
      openExceptions: data.openExceptions,
      openExceptionCount: data.openExceptionCount,
      excludeFromAging: data.excludeFromAging,
      excludeFromChase: data.excludeFromChase,
      exceptionCapabilities: data.exceptionCapabilities,
      exceptionSetupNote: data.exceptionSetupNote,
    });
  } catch (e: unknown) {
    return collectionsHttpResponse(e, 'collections/context');
  }
}
