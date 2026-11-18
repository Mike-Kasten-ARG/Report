import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { FOLLOW_UP_AT_FIELD } from "../../../../lib/collections/promiseModel";
import { PROMISED_AT_FIELD } from "../../../../lib/collections/ptpWorkflow";
import { loadPromiseSummaries } from "../../../../lib/collections/store";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function parseCustomerIds(value: string | null): string[] {
  const raw = String(value || "").trim();
  if (!raw) return [];
  const parts = raw.split(",");
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < parts.length; i++) {
    const id = String(parts[i] || "").trim().slice(0, 80);
    if (!id || seen[id]) continue;
    seen[id] = true;
    out.push(id);
  }
  return out;
}

/**
 * Letters worklist: broken/open PTP counts per customer from collection_promises.
 * GET /api/collections/promises/summary?customerId=C1
 * GET /api/collections/promises/summary?customerIds=C1,C2
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const data = await loadPromiseSummaries(scoped.tenant.tenantId, {
      customerId: searchParams.get("customerId") || searchParams.get("customer"),
      customerIds: parseCustomerIds(searchParams.get("customerIds") || searchParams.get("customers")),
    });
    return demoJson({
      field: FOLLOW_UP_AT_FIELD,
      promisedAtField: PROMISED_AT_FIELD,
      customers: data.customers,
      byCustomerId: data.byCustomerId,
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load promise summary";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/promises/summary');
  }
}
