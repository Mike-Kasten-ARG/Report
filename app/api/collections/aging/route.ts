import { NextResponse } from "next/server";
import { requireApiTenantScope, withProductExclusions } from "../../../lib/tenant-scope";
import { COLLECTIONS_AGING_BUCKETS } from "../../../lib/collections/aging";
import { loadCollectionsAgingSummary } from "../../../lib/collections/loadAging";
import { demoJson } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const data = await loadCollectionsAgingSummary({
      companyTag: scoped.scope.primary.tag,
      tenantTags: scoped.scope.tenantTags,
      scope: scoped.scope,
      filters: {
        q: searchParams.get("q") || "",
        customer: searchParams.get("customer") || "",
      },
    });
    if (data.error) {
      return NextResponse.json({ error: data.error }, { status: 500 });
    }
    return demoJson(withProductExclusions({
      ...data,
      definitions: COLLECTIONS_AGING_BUCKETS,
    }, scoped.productExclusions));
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load aging summary" }, { status: 500 });
  }
}
