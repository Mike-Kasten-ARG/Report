import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { tenantDisplayLabel } from "../../../lib/auth/tenantFilter";
import { loadDataFreshness } from "../../../lib/dataFreshness";
import { demoJson } from "../../../lib/demo/session";
import {
  IMPORT_HEALTH_STALE_HOURS,
  IMPORT_JOB_RUNNING_STALE_MINUTES,
  importHealthForFreshnessApi,
  loadImportHealth,
} from "../../../lib/importHealth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const scoped = await requireApiSessionTab("settings");
  if (!scoped.ok) return scoped.response;

  try {
    const companyTag = scoped.tenant.tenantCompanyTag;
    const report = await loadDataFreshness({ companyTag: companyTag });
    let extra = importHealthForFreshnessApi({
      timezone: report.timezone,
      checkedAt: new Date().toISOString(),
      staleHours: IMPORT_HEALTH_STALE_HOURS,
      runningStaleMinutes: IMPORT_JOB_RUNNING_STALE_MINUTES,
      overall: {
        health: report.stale ? "stale" : report.overall ? "fresh" : "failed",
        lifecycle: report.overall && report.overall.kind !== "as-of" ? "success" : "unknown",
        lastSuccess: report.overall && report.overall.kind !== "as-of" ? report.overall : null,
        lastFailure: null,
        runningCount: 0,
        queuedCount: 0,
        failedCount: 0,
        staleCount: report.stale ? 1 : 0,
        stale: report.stale,
      },
      jobs: [],
      domains: [],
      errors: [],
      sourceMode: report.sourceMode,
      sourceSummary: report.sourceSummary,
    });
    try {
      extra = importHealthForFreshnessApi(
        await loadImportHealth({
          companyTag: companyTag,
          freshness: report,
        })
      );
    } catch (healthErr: unknown) {
      extra.errors = [
        {
          source: "import-health",
          message:
            healthErr && (healthErr as { message?: string }).message
              ? String((healthErr as { message: string }).message)
              : "Failed to load import pipeline health",
        },
      ];
    }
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
      health: extra.health,
      errors: extra.errors,
      healthDomains: extra.healthDomains,
      pipeline: extra.pipeline,
    });
  } catch (e: unknown) {
    const message = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load data freshness";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
