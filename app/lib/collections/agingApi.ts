import { NextResponse } from "next/server";
import { requireCollectionsTenant } from "./letterAuth";
import { parseAgingSearchParams } from "./aging";
import { loadAgingCustomers, loadAgingSummary } from "./loadAging";

export async function respondAgingSummary(request: Request) {
  const scoped = await requireCollectionsTenant(request);
  if (!scoped.ok) return scoped.response;
  const data = await loadAgingSummary(scoped.companyTag);
  return NextResponse.json(data);
}

export async function respondAgingCustomers(request: Request, bucketFromPath?: string) {
  const scoped = await requireCollectionsTenant(request);
  if (!scoped.ok) return scoped.response;
  const url = new URL(request.url);
  if (bucketFromPath && !url.searchParams.get("bucket")) {
    url.searchParams.set("bucket", bucketFromPath);
  }
  const parsed = parseAgingSearchParams(url.searchParams);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const data = await loadAgingCustomers(scoped.companyTag, parsed.query);
  return NextResponse.json(data);
}
