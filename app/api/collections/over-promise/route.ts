import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import { loadOverPromiseWorklist } from "../../../lib/collections/loadOverPromise";
import { filterOverPromiseRows, summarizeOverPromise } from "../../../lib/collections/overPromise";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Over-promise invoice worklist.
 * Joins Coder 5 GET /api/collections/promises (invoiceIds[]) to open AR.
 * Does not use GET /api/collections/promises/summary (counts only).
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const data = await loadOverPromiseWorklist({
      tenantId: scoped.tenant.tenantId,
      companyTag: scoped.companyTag,
    });
    const q = String(searchParams.get("q") || searchParams.get("customer") || "").trim();
    const rows = q ? filterOverPromiseRows(data.rows, q) : data.rows;
    return NextResponse.json({
      rows: rows,
      summary: q ? summarizeOverPromise(rows) : data.summary,
      source: data.source,
      promiseCount: data.promiseCount,
      filtered: rows.length !== data.rows.length,
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load over-promise worklist";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: collectionsSetupHttpStatus(msg) });
  }
}
