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
      const message =
        healthErr && (healthErr as { message?: string }).message
          ? String((healthErr as { message: string }).message)
          : "Failed to load import pipeline health";
      extra.errors = [
        {
          source: "import-health",
          summary: message,
          status: "error",
          detail: message,
          message: message,
        },
      ];
    }
    const healthById: Record<string, (typeof extra.healthDomains)[number]> = {};
    for (let i = 0; i < extra.healthDomains.length; i++) {
      healthById[extra.healthDomains[i].id] = extra.healthDomains[i];
    }
    const domains = report.domains.map(function (row) {
      const health = healthById[row.id];
      return {
        id: row.id,
        label: row.label,
        stamp: row.stamp,
        lastSuccess: health ? health.lastSuccess : row.stamp,
        asOf: row.asOf,
        missing: row.missing,
        note: health && health.note ? health.note : row.note,
        status: health ? health.status : report.stale ? "stale" : "fresh",
        tables: health ? health.tables : [],
        rowTotal: health ? health.rowTotal : null,
        rowDelta: health ? health.rowDelta : null,
      };
    });
    return demoJson({
      timezone: report.timezone,
      overall: report.overall,
      overallStatus: extra.overallStatus,
      stale: report.stale,
      staleHours: IMPORT_HEALTH_STALE_HOURS,
      domains: domains,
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
      snapshotAt: extra.snapshotAt,
      snapshotNote: extra.snapshotNote,
      recon: extra.recon,
    });
  } catch (e: unknown) {
    const message = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load data freshness";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
