/**
 * Master-only usage-by-tenant report.
 * GET /api/admin/usage?product=bi|crm|collections&days=7|30|90
 */
import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import { loadUsageReport } from "../../../lib/admin/usage/load";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated.response;
  const { searchParams } = new URL(request.url);
  try {
    const report = await loadUsageReport({
      product: searchParams.get("product"),
      days: searchParams.get("days"),
    });
    return NextResponse.json(report);
  } catch (e: any) {
    return NextResponse.json(
      { error: e && e.message ? e.message : "Failed to load usage report" },
      { status: 500 }
    );
  }
}
