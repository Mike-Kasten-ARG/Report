import { NextResponse } from "next/server";
import { requireCollectionsTenantScope } from "../../../../lib/collections/letterAuth";
import { loadContextCustomers, parseContextBucket } from "../../../../lib/collections/contextCustomers";
import { demoJson } from "../../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Customer list for Collection Letters context (notes + promises).
 * Honors Coder 2's ?bucket= contract. Does not generate PDFs.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const data = await loadContextCustomers({
      companyTag: scoped.scope.primary.tag,
      tenantTags: scoped.scope.tenantTags,
      scope: scoped.scope,
      bucket: parseContextBucket(searchParams.get("bucket")),
      q: searchParams.get("q"),
    });
    return demoJson(data);
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load customers" }, { status: 500 });
  }
}
