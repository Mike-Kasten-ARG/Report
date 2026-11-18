import { NextResponse } from "next/server";
import { humanCollectorError } from "../../../lib/collections/assignment";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import { loadCollectorsDesk } from "../../../lib/collections/loadCollectors";
import { demoJson } from "../../../lib/demo/session";
import { collectionsHttpResponse } from "../../../lib/collections/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const data = await loadCollectorsDesk({
      companyTag: scoped.companyTag,
      tenantId: scoped.tenant.tenantId,
      username: scoped.username,
      owner: searchParams.get("owner"),
      scope: scoped.scope,
    });
    return demoJson(data);
  } catch (e: unknown) {
    return collectionsHttpResponse(e, 'collections/collectors', { setupCopy: humanCollectorError });
  }
}
