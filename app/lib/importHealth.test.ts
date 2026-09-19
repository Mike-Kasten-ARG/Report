import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { loadDataFreshness, type FreshnessQueryFn } from "./dataFreshness";
import {
  IMPORT_HEALTH_STALE_HOURS,
  IMPORT_JOB_RUNNING_STALE_MINUTES,
  classifyJobHealth,
  classifyLifecycleStatus,
  domainToHealthRow,
  importHealthForFreshnessApi,
  inferLifecycleFromRow,
  isRunningTooLong,
  loadImportHealth,
  matchJobToDomain,
  overallHealthFromJobs,
  rowEventAt,
  worstHealth,
} from "./importHealth";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("lifecycle tokens map success / failed / running / queued", function () {
  assert.equal(classifyLifecycleStatus("SUCCESS"), "success");
  assert.equal(classifyLifecycleStatus("completed"), "success");
  assert.equal(classifyLifecycleStatus("failed"), "failed");
  assert.equal(classifyLifecycleStatus("in-progress"), "running");
  assert.equal(classifyLifecycleStatus("IN_PROGRESS"), "running");
  assert.equal(classifyLifecycleStatus("pending"), "queued");
  assert.equal(classifyLifecycleStatus("queued"), "queued");
  assert.equal(classifyLifecycleStatus(""), null);
  assert.equal(classifyLifecycleStatus("weird"), null);
});

test("inferLifecycleFromRow uses timestamps when status is absent", function () {
  assert.equal(
    inferLifecycleFromRow({
      status: null,
      startedAt: "2026-09-16T10:00:00.000Z",
      finishedAt: null,
      queuedAt: "2026-09-16T09:00:00.000Z",
      failedAt: null,
      error: null,
      loadedAt: null,
    }),
    "running"
  );
  assert.equal(
    inferLifecycleFromRow({
      status: null,
      startedAt: null,
      finishedAt: null,
      queuedAt: "2026-09-16T09:00:00.000Z",
      failedAt: null,
      error: null,
      loadedAt: null,
    }),
    "queued"
  );
  assert.equal(
    inferLifecycleFromRow({
      status: null,
      startedAt: null,
      finishedAt: "2026-09-16T06:00:00.000Z",
      queuedAt: null,
      failedAt: null,
      error: null,
      loadedAt: "2026-09-16T06:00:00.000Z",
    }),
    "success"
  );
  assert.equal(
    inferLifecycleFromRow({
      status: null,
      startedAt: null,
      finishedAt: null,
      queuedAt: null,
      failedAt: "2026-09-16T06:10:00.000Z",
      error: "timeout",
      loadedAt: null,
    }),
    "failed"
  );
});

test("stale rules: 36h last success and 180m running, date-only never stale", function () {
  assert.equal(IMPORT_HEALTH_STALE_HOURS, 36);
  assert.equal(IMPORT_JOB_RUNNING_STALE_MINUTES, 180);
  const now = new Date("2026-09-16T12:00:00.000Z");
  assert.equal(isRunningTooLong("2026-09-16T10:00:00.000Z", now), false);
  assert.equal(isRunningTooLong("2026-09-16T08:59:00.000Z", now), true);
  assert.equal(classifyJobHealth({ lifecycle: "success", lastSuccessIso: "2026-09-16T06:12:00.000Z", now: now }).health, "fresh");
  assert.equal(
    classifyJobHealth({
      lifecycle: "success",
      lastSuccessIso: "2026-09-14T06:12:00.000Z",
      now: now,
    }).staleReason,
    "last-success-old"
  );
  assert.equal(
    classifyJobHealth({
      lifecycle: "running",
      lastSuccessIso: "2026-09-16T06:00:00.000Z",
      runningStartedIso: "2026-09-16T08:00:00.000Z",
      now: now,
    }).staleReason,
    "running-too-long"
  );
  assert.equal(classifyJobHealth({ lifecycle: "failed", lastSuccessIso: "2026-09-14T06:12:00.000Z", now: now }).health, "failed");
  assert.equal(classifyJobHealth({ lifecycle: "success", lastSuccessIso: "2026-09-15", now: now }).stale, false);
});

test("worstHealth and overallHealthFromJobs: failed > partial > stale > fresh", function () {
  assert.equal(worstHealth(["fresh", "stale", "failed"]), "failed");
  assert.equal(overallHealthFromJobs([{ health: "failed" }, { health: "fresh" }]), "partial");
  assert.equal(overallHealthFromJobs([{ health: "stale" }, { health: "fresh" }]), "partial");
  assert.equal(overallHealthFromJobs([{ health: "stale" }, { health: "stale" }]), "stale");
  assert.equal(overallHealthFromJobs([{ health: "failed" }, { health: "failed" }]), "failed");
  assert.equal(overallHealthFromJobs([{ health: "fresh" }]), "fresh");
  assert.equal(overallHealthFromJobs([{ health: "failed", missing: true }, { health: "fresh" }]), "fresh");
});

test("job names map onto freshness domain ids", function () {
  assert.equal(matchJobToDomain("invoices"), "invoices");
  assert.equal(matchJobToDomain("nte_invoice_h"), "invoices");
  assert.equal(matchJobToDomain("open_ar"), "ar");
  assert.equal(matchJobToDomain("inventory_status"), "inventory");
  assert.equal(matchJobToDomain("nte_so_h"), "open-orders");
  assert.equal(matchJobToDomain("quotes"), "quotes");
  assert.equal(rowEventAt({
    lifecycle: "running",
    startedAt: "2026-09-16T10:00:00.000Z",
    finishedAt: "2026-09-16T06:00:00.000Z",
    queuedAt: "2026-09-16T09:00:00.000Z",
    failedAt: null,
    loadedAt: null,
  }), "2026-09-16T10:00:00.000Z");
});

test("missing optional domain tables do not fail pipeline health", function () {
  const now = new Date("2026-09-16T12:00:00.000Z");
  const row = domainToHealthRow(
    {
      id: "customers",
      label: "Customers",
      stamp: null,
      asOf: null,
      missing: true,
      note: "This extract table is not on Neon for this tenant.",
    },
    now
  );
  assert.equal(row.status, "fresh");
  assert.equal(row.missing, true);
  assert.equal(row.lifecycle, "unknown");
});

function schemaQuery(tables: string[], columns: Array<{ table_name: string; column_name: string; data_type: string }>) {
  return async function query(text: string): Promise<unknown> {
    if (text.indexOf("information_schema.tables") >= 0) {
      return tables.map(function (table_name) {
        return { table_name: table_name };
      });
    }
    if (text.indexOf("information_schema.columns") >= 0) return columns;
    return [];
  };
}

test("loadImportHealth reads job-log last success / failure / running / queued", async function () {
  const columns = [
    { table_name: "nte_sync_log", column_name: "status", data_type: "text" },
    { table_name: "nte_sync_log", column_name: "job_name", data_type: "text" },
    { table_name: "nte_sync_log", column_name: "started_at", data_type: "timestamp with time zone" },
    { table_name: "nte_sync_log", column_name: "finished_at", data_type: "timestamp with time zone" },
    { table_name: "nte_sync_log", column_name: "queued_at", data_type: "timestamp with time zone" },
    { table_name: "nte_sync_log", column_name: "error", data_type: "text" },
    { table_name: "nte_sync_log", column_name: "loaded_at", data_type: "timestamp with time zone" },
    { table_name: "nte_sync_log", column_name: "tenant_id", data_type: "text" },
    { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
    { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
  ];
  const query: FreshnessQueryFn = async function (text) {
    const schema = await schemaQuery(["nte_sync_log", "nte_invoice_h"], columns)(text);
    if (Array.isArray(schema) && schema.length) return schema;
    if (text.indexOf("LIMIT 80") >= 0) {
      return [
        {
          status: "running",
          job_name: "invoices",
          started_at: "2026-09-16T11:30:00.000Z",
          finished_at: null,
          queued_at: "2026-09-16T11:29:00.000Z",
          error: null,
          loaded_at: null,
        },
        {
          status: "failed",
          job_name: "ar",
          started_at: "2026-09-16T06:00:00.000Z",
          finished_at: "2026-09-16T06:05:00.000Z",
          queued_at: "2026-09-16T05:59:00.000Z",
          error: "AR extract timed out",
          loaded_at: "2026-09-16T06:05:00.000Z",
        },
        {
          status: "queued",
          job_name: "inventory",
          started_at: null,
          finished_at: null,
          queued_at: "2026-09-16T11:40:00.000Z",
          error: null,
          loaded_at: null,
        },
        {
          status: "success",
          job_name: "invoices",
          started_at: "2026-09-16T05:50:00.000Z",
          finished_at: "2026-09-16T06:10:00.000Z",
          queued_at: "2026-09-16T05:49:00.000Z",
          error: null,
          loaded_at: "2026-09-16T06:10:00.000Z",
        },
      ];
    }
    if (text.indexOf("nte_sync_log") >= 0) return [{ stamp: "2026-09-16T06:10:00.000Z" }];
    if (text.indexOf("nte_invoice_h") >= 0) return [{ stamp: "2026-09-16T06:10:00.000Z" }];
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-16T12:00:00.000Z"),
  });
  assert.equal(report.sourceMode, "job-log");
  assert.equal(report.timezone, "America/New_York");
  assert.equal(report.staleHours, 36);
  assert.equal(report.runningStaleMinutes, 180);
  assert.equal(report.overall.runningCount, 1);
  assert.equal(report.overall.queuedCount, 1);
  assert.equal(report.overall.failedCount, 1);
  assert.equal(report.overall.lifecycle, "running");
  assert.equal(report.overall.health, "partial");
  const invoices = report.jobs.find(function (job) {
    return job.id === "invoices";
  });
  assert.equal(invoices && invoices.lifecycle, "running");
  assert.equal(invoices && invoices.lastSuccess && invoices.lastSuccess.iso, "2026-09-16T06:10:00.000Z");
  assert.equal(invoices && invoices.runningForMinutes, 30);
  assert.equal(invoices && invoices.stale, false);
  const ar = report.jobs.find(function (job) {
    return job.id === "ar";
  });
  assert.equal(ar && ar.lifecycle, "failed");
  assert.equal(ar && ar.health, "failed");
  assert.equal(ar && ar.error, "AR extract timed out");
  const inventory = report.jobs.find(function (job) {
    return job.id === "inventory";
  });
  assert.equal(inventory && inventory.lifecycle, "queued");
  assert.match(report.sourceSummary, /job logs/);
  assert.doesNotMatch(report.sourceSummary, /Hermes/i);
});

test("loadImportHealth falls back to freshness watermarks when the log has no status columns", async function () {
  const query: FreshnessQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [{ table_name: "nte_sync_log" }, { table_name: "nte_invoice_h" }];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_sync_log", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_sync_log", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("LIMIT 80") >= 0) throw new Error("should not read job rows without status columns");
    if (text.indexOf("nte_sync_log") >= 0) return [{ stamp: "2026-09-16T06:05:00.000Z" }];
    if (text.indexOf("nte_invoice_h") >= 0) return [{ stamp: "2026-09-16T06:00:00.000Z" }];
    return [];
  };
  const now = new Date("2026-09-16T12:00:00.000Z");
  const freshness = await loadDataFreshness({ companyTag: "yb", query: query, now: now });
  const report = await loadImportHealth({ companyTag: "yb", query: query, now: now, freshness: freshness });
  assert.equal(report.sourceMode, "watermark");
  assert.equal(report.jobs.length, 1);
  assert.equal(report.jobs[0].id, "inform-nte");
  assert.equal(report.jobs[0].lifecycle, "success");
  assert.equal(report.jobs[0].health, "fresh");
  assert.equal(report.overall.lastSuccess && report.overall.lastSuccess.iso, "2026-09-16T06:05:00.000Z");
  assert.equal(report.overall.runningCount, 0);
  assert.equal(report.overall.failedCount, 0);
  const invoices = report.domains.find(function (row) {
    return row.id === "invoices";
  });
  assert.equal(invoices && invoices.status, "fresh");
  assert.equal(invoices && invoices.lastSuccess && invoices.lastSuccess.kind, "load");
});

test("loadImportHealth marks last success stale after 36 hours", async function () {
  const query: FreshnessQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) return [{ table_name: "nte_inventory_value" }];
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_inventory_value", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_inventory_value", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("nte_inventory_value") >= 0) return [{ stamp: "2026-09-14T06:00:00.000Z" }];
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-16T12:00:00.000Z"),
  });
  assert.equal(report.overall.health, "stale");
  assert.equal(report.jobs[0].staleReason, "last-success-old");
  assert.equal(report.overall.stale, true);
});

test("as-of-only extracts stay fresh and never invent a failed job", async function () {
  const query: FreshnessQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) return [{ table_name: "nte_invoice_h" }];
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_invoice_h", column_name: "inv_date", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("inv_date") >= 0) return [{ stamp: "2026-09-15" }];
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-16T12:00:00.000Z"),
  });
  assert.equal(report.sourceMode, "as-of-fallback");
  assert.equal(report.jobs.length, 0);
  assert.equal(report.overall.health, "fresh");
  assert.equal(report.overall.lifecycle, "unknown");
  const invoices = report.domains.find(function (row) {
    return row.id === "invoices";
  });
  assert.equal(invoices && invoices.status, "fresh");
  assert.equal(invoices && invoices.lifecycle, "unknown");
  assert.equal(invoices && invoices.lastSuccess && invoices.lastSuccess.kind, "as-of");
});

test("freshness API helper keeps existing fields and adds health / pipeline", function () {
  const extra = importHealthForFreshnessApi({
    timezone: "America/New_York",
    checkedAt: "2026-09-16T12:00:00.000Z",
    staleHours: 36,
    runningStaleMinutes: 180,
    overall: {
      health: "fresh",
      lifecycle: "success",
      lastSuccess: null,
      lastFailure: null,
      runningCount: 0,
      queuedCount: 0,
      failedCount: 0,
      staleCount: 0,
      stale: false,
    },
    jobs: [],
    domains: [],
    errors: [],
    sourceMode: "empty",
    sourceSummary: "empty",
  });
  assert.equal(extra.health, "fresh");
  assert.equal(extra.overallStatus, "fresh");
  assert.deepEqual(extra.errors, []);
  assert.ok(extra.pipeline);
  assert.equal(extra.pipeline.overall.lifecycle, "success");
  assert.ok(extra.recon);
  assert.deepEqual(extra.recon.checks, []);
});

test("import health is read-only, Workspace-gated, and never mentions Hermes", function () {
  const lib = read("app/lib/importHealth.ts");
  const freshnessApi = read("app/api/settings/freshness/route.ts");
  const healthApi = read("app/api/settings/import-health/route.ts");
  assert.doesNotMatch(lib, /CREATE TABLE/i);
  assert.doesNotMatch(lib, /ALTER TABLE/i);
  assert.doesNotMatch(lib, /Hermes/i);
  assert.doesNotMatch(lib, /commission/i);
  assert.match(lib, /information_schema/);
  assert.match(freshnessApi, /requireApiSessionTab\("settings"\)/);
  assert.match(freshnessApi, /loadImportHealth/);
  assert.match(freshnessApi, /demoJson/);
  assert.match(freshnessApi, /overallStatus/);
  assert.match(freshnessApi, /stamp: row.stamp/);
  assert.match(healthApi, /requireApiSessionTab\("settings"\)/);
  assert.match(healthApi, /loadImportHealth/);
  assert.match(healthApi, /demoJson/);
  assert.match(healthApi, /tenantDisplayLabel/);
});
