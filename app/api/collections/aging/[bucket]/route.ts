import { NextResponse } from "next/server";
import { requireApiTenantScope } from "../../../../lib/tenant-scope";
import { COLLECTIONS_AGING_BUCKETS, agingLiteFromSearch, parseAgingBucketParam } from "../../../../lib/collections/aging";
import { loadCollectionsAgingBucket } from "../../../../lib/collections/loadAging";
import { demoJson } from "../../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request, ctx: { params: { bucket: string } }) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const bucket = parseAgingBucketParam(ctx.params.bucket);
    if (!bucket) {
      return NextResponse.json(
        {
          error: "Unknown aging bucket",
          buckets: COLLECTIONS_AGING_BUCKETS.map(function (row) {
            return row.id;
          }),
        },
        { status: 400 }
      );
    }
    const { searchParams } = new URL(request.url);
    const lite = (searchParams.has("lite") || searchParams.has("core")) && agingLiteFromSearch(searchParams);
    const data = await loadCollectionsAgingBucket({
      companyTag: scoped.scope.primary.tag,
      tenantTags: scoped.scope.tenantTags,
      scope: scoped.scope,
      bucket: bucket,
      lite: lite,
      filters: {
        q: searchParams.get("q") || "",
        customer: searchParams.get("customer") || "",
      },
    });
    return demoJson(data);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load aging bucket" }, { status: 500 });
  }
}
