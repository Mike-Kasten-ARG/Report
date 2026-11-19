import { NextResponse } from "next/server";
import { requireApiTenantScope, withProductExclusions } from "../tenant-scope";
import { demoJson } from "../demo/session";
import { COLLECTIONS_AGING_BUCKETS, agingLiteFromSearch, parseAgingBucketParam } from "./aging";
import { toHomepageAgingBuckets } from "./agingHomepage";
import { loadCollectionsAgingBucket, loadCollectionsAgingSummary } from "./loadAging";
import { internalErrorResponse } from "../http/internalError";

function agingFilters(searchParams: URLSearchParams) {
  return {
    q: searchParams.get("q") || "",
    customer: searchParams.get("customer") || searchParams.get("custNum") || "",
  };
}

/** Coder 4 card alias: GET /api/collections/aging/buckets — same loader as GET /api/collections/aging. */
export async function respondAgingBuckets(request: Request) {
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped.response;
  const { searchParams } = new URL(request.url);
  const summary = await loadCollectionsAgingSummary({
    companyTag: scoped.scope.primary.tag,
    tenantTags: scoped.scope.tenantTags,
    scope: scoped.scope,
    filters: agingFilters(searchParams),
  });
  if (summary.error) {
    return internalErrorResponse(summary.error, "collections/aging/buckets");
  }
  const cards = toHomepageAgingBuckets(summary);
  return demoJson(withProductExclusions({
    buckets: cards.buckets,
    totals: cards.totals,
    asOf: summary.asOf,
    truncated: summary.truncated,
    note: summary.note,
    bucketParam: "bucket",
  }, scoped.productExclusions));
}

/** Customer drill alias of GET /api/collections/aging/:bucket */
export async function respondAgingCustomers(request: Request, bucketFromPath?: string) {
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped.response;
  const { searchParams } = new URL(request.url);
  const bucket = parseAgingBucketParam(bucketFromPath || searchParams.get("bucket"));
  if (!bucket) {
    return NextResponse.json(
      {
        error: "Unknown aging bucket. Use bucket=current|1-30|30-60|60-90|90-120|120+",
        buckets: COLLECTIONS_AGING_BUCKETS.map(function (row) {
          return row.id;
        }),
      },
      { status: 400 }
    );
  }
  const data = await loadCollectionsAgingBucket({
    companyTag: scoped.scope.primary.tag,
    tenantTags: scoped.scope.tenantTags,
    scope: scoped.scope,
    bucket: bucket,
    lite: agingLiteFromSearch(searchParams) && (searchParams.has("lite") || searchParams.has("core")),
    filters: agingFilters(searchParams),
  });
  if (data.error) {
    return internalErrorResponse(data.error, "collections/aging/customers");
  }
  return demoJson(withProductExclusions(data, scoped.productExclusions));
}
