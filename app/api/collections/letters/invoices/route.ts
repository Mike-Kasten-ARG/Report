import { NextResponse } from "next/server";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { parseCollectionsBucket } from "../../../../lib/collections/buckets";
import { agingLiteFromSearch } from "../../../../lib/collections/aging";
import { loadLetterCustomersByBucket } from "../../../../lib/collections/invoices";
import { demoJson } from "../../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Letters-page invoice list grouped by customer.
 * Prefer GET /api/collections/aging/invoices; this is the tenant-scoped fallback.
 * Lite/core by default so bucket drills paint without scanning the full AR book.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const bucket = parseCollectionsBucket(searchParams.get("bucket") || searchParams.get("aging"));
    const data = await loadLetterCustomersByBucket({
      companyTag: scoped.companyTag,
      bucket: bucket,
      lite: agingLiteFromSearch(searchParams),
    });
    return demoJson(data);
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load invoices" }, { status: 500 });
  }
}
