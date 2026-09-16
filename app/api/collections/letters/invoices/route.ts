import { NextResponse } from "next/server";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { parseCollectionsBucket } from "../../../../lib/collections/buckets";
import { loadLetterCustomersByBucket } from "../../../../lib/collections/invoices";
import { letterLoadMode } from "../../../../lib/collections/letterLoad";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Letters-page invoice list grouped by customer.
 * ?core=1 lite worklist (first paint). ?slices=1 invoice lines after interactive.
 * Prefer Coder 1 aging invoice APIs when they land; this is the tenant-scoped fallback
 * so /collections/letters can print without rebuilding the aging dashboard.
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
      mode: letterLoadMode(searchParams),
    });
    return NextResponse.json(data);
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load invoices" }, { status: 500 });
  }
}
