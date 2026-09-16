import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { COLLECTIONS_AGING_BUCKETS } from "../../../lib/collections/aging";
import { loadCollectionsAgingSummary } from "../../../lib/collections/loadAging";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) return scoped.response;
  const { searchParams } = new URL(request.url);
  const data = await loadCollectionsAgingSummary({
    companyTag: String(scoped.companyTag || ""),
    filters: {
      q: searchParams.get("q") || "",
      customer: searchParams.get("customer") || "",
    },
  });
  return NextResponse.json({
    ...data,
    definitions: COLLECTIONS_AGING_BUCKETS,
  });
}
