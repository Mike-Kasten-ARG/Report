import { NextResponse } from "next/server";
import { humanCollectorError } from "../../../lib/collections/assignment";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import { loadCollectorsDesk } from "../../../lib/collections/loadCollectors";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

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
    const msg = e instanceof Error ? e.message : "Failed to load collectors";
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: humanCollectorError(msg) }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: humanCollectorError(msg) }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/collectors');
  }
}
