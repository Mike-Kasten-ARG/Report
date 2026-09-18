import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { tenantDisplayLabel } from "../../../lib/auth/tenantFilter";
import { loadDataFreshness } from "../../../lib/dataFreshness";
import { demoJson } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const scoped = await requireApiSessionTab("settings");
  if (!scoped.ok) return scoped.response;

  try {
    const report = await loadDataFreshness({ companyTag: scoped.tenant.tenantCompanyTag });
    return demoJson({
      timezone: report.timezone,
      overall: report.overall,
      stale: report.stale,
      domains: report.domains,
      sourceMode: report.sourceMode,
      sourceSummary: report.sourceSummary,
      tenantLabel: tenantDisplayLabel({
        name: scoped.tenant.tenantName,
        companyTag: scoped.tenant.tenantCompanyTag,
      }),
    });
  } catch (e: unknown) {
    const message = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load data freshness";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
