import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { openExceptionRows } from "../../../../lib/collections/exceptionContract";
import { exceptionCapabilitiesNote } from "../../../../lib/collections/exceptionWorkflow";
import { getExceptionWorkflowCaps, loadExceptionSummaries } from "../../../../lib/collections/exceptionStore";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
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
 * Coder 5 ownership worklists: open exception counts per customer.
 * GET /api/collections/exceptions/summary?customerId=C1
 * GET /api/collections/exceptions/summary?customerIds=C1,C2
 * Do not write collection_exceptions or assignment tables from that lane.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const data = await loadExceptionSummaries(scoped.tenant.tenantId, {
      customerId: searchParams.get("customerId") || searchParams.get("customer"),
      customerIds: parseCustomerIds(searchParams.get("customerIds") || searchParams.get("customers")),
    });
    const capabilities = await getExceptionWorkflowCaps();
    return demoJson({
      customers: data.customers,
      byCustomerId: data.byCustomerId,
      openExceptions: openExceptionRows(data.openExceptions),
      counts: data.counts,
      capabilities: capabilities,
      setupNote: exceptionCapabilitiesNote(capabilities),
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load exception summary";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/exceptions/summary');
  }
}
