import { NextResponse } from "next/server";
import { requireApiSessionUser } from "../../lib/auth/sessionTenant";
import { loadDataFreshness } from "../../lib/dataFreshness";
import { badgeFromFreshness } from "../../lib/freshnessBadge";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Slim freshness for table / builder badges. Any signed-in tenant may read it. */
export async function GET() {
  const scoped = await requireApiSessionUser();
  if (!scoped.ok) return scoped.response;
  if (!scoped.tenant) {
    return NextResponse.json(badgeFromFreshness({}));
  }
  try {
    const report = await loadDataFreshness({ companyTag: scoped.tenant.tenantCompanyTag });
    return NextResponse.json(badgeFromFreshness(report));
  } catch (e: unknown) {
    const message =
      e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load freshness";
    return internalErrorResponse(e, "freshness");
  }
}
