import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { requireCollectionsTenantScope } from "../../../lib/collections/letterAuth";
import { loadOverPromiseWorklist } from "../../../lib/collections/loadOverPromise";
import {
  filterExceedingPromiseCustomers,
  filterOverPromiseRows,
  summarizeExceedingPromise,
  summarizeOverPromise,
} from "../../../lib/collections/overPromise";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Invoices exceeding promise.
 * Customer grain: open AR > sum of that customer's non-kept collection_promises.
 * Invoice grain (rows): join via promise.invoiceIds[] for tagged PTPs.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const data = await loadOverPromiseWorklist({
      tenantId: scoped.scope.tenantIds,
      companyTag: scoped.scope.primary.tag,
      tenantTags: scoped.scope.tenantTags,
      scope: scoped.scope,
    });
    const q = String(searchParams.get("q") || searchParams.get("customer") || "").trim();
    const customers = q ? filterExceedingPromiseCustomers(data.customers, q) : data.customers;
    const rows = q ? filterOverPromiseRows(data.rows, q) : data.rows;
    return demoJson({
      customers: customers,
      rows: rows,
      summary: q
        ? customers.length
          ? summarizeExceedingPromise(customers)
          : summarizeOverPromise(rows)
        : data.summary,
      source: data.source,
      promiseCount: data.promiseCount,
      filtered: customers.length !== data.customers.length || rows.length !== data.rows.length,
      logic: "open-ar-exceeds-customer-promise",
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load exceeding-promise worklist";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/over-promise');
  }
}
