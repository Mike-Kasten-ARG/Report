import { NextResponse } from "next/server";
import { requireApiSessionTenant } from "../../lib/auth/sessionTenant";
import { loadDataFreshness } from "../../lib/dataFreshness";
import { badgeFromFreshness } from "../../lib/freshnessBadge";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Slim freshness for table / builder badges. Any signed-in tenant may read it. */
export async function GET() {
  const scoped = await requireApiSessionTenant();
  if (!scoped.ok) return scoped.response;
  try {
    const report = await loadDataFreshness({ companyTag: scoped.tenant.tenantCompanyTag });
    return NextResponse.json(badgeFromFreshness(report));
  } catch (e: unknown) {
    const message =
      e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load freshness";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
