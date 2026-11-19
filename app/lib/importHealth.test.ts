import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  classifyDomainHealth,
  classifyWatermarkJob,
  countsChanged,
  formatRowCount,
  formatRowDelta,
  healthBanner,
  countTableRows,
  IMPORT_HEALTH_COUNT_PUBLIC,
  loadImportHealth,
  previousCountsFromSnapshot,
  publicImportHealthDetail,
  shouldWriteSnapshot,
  snapshotPayloadFromDomains,
  summarizeHealth,
  summarizeProduct,
  watermarkLooksFailed,
  watermarkLooksQueued,
  watermarkLooksRunning,
  worstHealth,
  type ImportHealthQueryFn,
} from "./importHealth";
import { loadImportHealthPage } from "./importHealthLoad";
import { classifyBiProduct, classifyCrmProduct } from "./importHealthProducts";
import {
  classifyLifecycleStatus,
  inferJobStateFromExtract,
  inferLifecycleFromRow,
  isJobRunningStale,
  matchJobToDomain,
} from "./importHealthJobs";
import { toImportHealthUiPayload } from "./importHealthPayload";
import { isImportHealthUiPayload } from "./importHealth/uiContract";
import { NAV_SECTIONS, SETTINGS_TAB_ID } from "./nav/tabs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("health rank prefers failed over partial over stale over running over queued", function () {
  assert.equal(worstHealth(["fresh", "queued"]), "queued");
  assert.equal(worstHealth(["queued", "running"]), "running");
  assert.equal(worstHealth(["running", "stale"]), "stale");
  assert.equal(worstHealth(["stale", "partial"]), "partial");
  assert.equal(worstHealth(["partial", "failed", "fresh"]), "failed");
  assert.equal(summarizeHealth("fresh"), "Healthy");
  assert.equal(summarizeHealth("stale"), "Stale");
  assert.equal(summarizeHealth("running"), "Running");
  assert.equal(healthBanner("stale").tone, "stale");
  assert.equal(healthBanner("failed").tone, "failed");
  assert.match(healthBanner("stale").text, /hours/);
});

test("Purchasing with this tenant's PO book and 0 receipt rows is Partial, not Healthy", function () {
  assert.equal(
    classifyDomainHealth({
      missingRequired: false,
      missingOptionalOnly: false,
      tablesMissingRequired: 0,
      tablesExpectedRequired: 3,
      emptyWhileSiblingsHaveRows: false,
      loadStale: false,
      watermarkFailed: false,
      runningTooLong: false,
      watermarkRunning: false,
      watermarkQueued: false,
      reconPartial: false,
      coveragePartial: true,
      hasRows: true,
      hasStamp: true,
      hasFreshClock: true,
      present: true,
    }),
    "partial"
  );
});

test("classifyDomainHealth maps missing, empty, stale, and recon gaps", function () {
  assert.equal(
    classifyDomainHealth({
      missingRequired: true,
      missingOptionalOnly: false,
      tablesMissingRequired: 1,
      tablesExpectedRequired: 1,
      emptyWhileSiblingsHaveRows: true,
      loadStale: false,
      watermarkFailed: false,
      runningTooLong: false,
      watermarkRunning: false,
      watermarkQueued: false,
      reconPartial: false,
      hasRows: false,
      hasStamp: false,
      hasFreshClock: false,
      present: false,
    }),
    "failed"
  );
  assert.equal(
    classifyDomainHealth({
      missingRequired: false,
      missingOptionalOnly: false,
      tablesMissingRequired: 1,
      tablesExpectedRequired: 2,
      emptyWhileSiblingsHaveRows: false,
      loadStale: false,
      watermarkFailed: false,
      runningTooLong: false,
      watermarkRunning: false,
      watermarkQueued: false,
      reconPartial: false,
      hasRows: true,
      hasStamp: true,
      hasFreshClock: true,
      present: true,
    }),
    "partial"
  );
  assert.equal(
    classifyDomainHealth({
      missingRequired: false,
      missingOptionalOnly: false,
      tablesMissingRequired: 0,
      tablesExpectedRequired: 1,
      emptyWhileSiblingsHaveRows: false,
      loadStale: true,
      watermarkFailed: false,
      runningTooLong: false,
      watermarkRunning: false,
      watermarkQueued: false,
      reconPartial: false,
      hasRows: true,
      hasStamp: true,
      hasFreshClock: false,
      present: true,
    }),
    "stale"
  );
  assert.equal(
    classifyDomainHealth({
      missingRequired: false,
      missingOptionalOnly: false,
      tablesMissingRequired: 0,
      tablesExpectedRequired: 1,
      emptyWhileSiblingsHaveRows: false,
      loadStale: false,
      watermarkFailed: false,
      runningTooLong: false,
      watermarkRunning: false,
      watermarkQueued: false,
      reconPartial: false,
      hasRows: true,
      hasStamp: true,
      hasFreshClock: true,
      present: true,
    }),
    "fresh"
  );
  assert.equal(
    classifyDomainHealth({
      missingRequired: false,
      missingOptionalOnly: false,
      tablesMissingRequired: 0,
      tablesExpectedRequired: 1,
      emptyWhileSiblingsHaveRows: false,
      loadStale: false,
      watermarkFailed: false,
      runningTooLong: false,
      watermarkRunning: false,
      watermarkQueued: false,
      reconPartial: false,
      hasRows: true,
      hasStamp: true,
      hasFreshClock: false,
      present: true,
    }),
    "stale"
  );
  assert.equal(
    classifyDomainHealth({
      missingRequired: false,
      missingOptionalOnly: false,
      tablesMissingRequired: 0,
      tablesExpectedRequired: 1,
      emptyWhileSiblingsHaveRows: false,
      loadStale: false,
      watermarkFailed: false,
      runningTooLong: false,
      watermarkRunning: false,
      watermarkQueued: false,
      reconPartial: true,
      hasRows: true,
      hasStamp: true,
      hasFreshClock: true,
      present: true,
    }),
    "partial"
  );
  assert.equal(
    classifyDomainHealth({
      missingRequired: false,
      missingOptionalOnly: false,
      tablesMissingRequired: 0,
      tablesExpectedRequired: 1,
      emptyWhileSiblingsHaveRows: false,
      loadStale: false,
      watermarkFailed: false,
      runningTooLong: false,
      watermarkRunning: true,
      watermarkQueued: false,
      reconPartial: false,
      hasRows: true,
      hasStamp: true,
      hasFreshClock: true,
      present: true,
    }),
    "running"
  );
});

test("watermarkLooksFailed reads extract status language and ignores success", function () {
  assert.equal(watermarkLooksFailed("success", ""), false);
  assert.equal(watermarkLooksFailed("failed", "timeout"), true);
  assert.equal(watermarkLooksFailed("partial", "lines skipped"), true);
  assert.equal(watermarkLooksFailed("", ""), false);
  assert.equal(watermarkLooksRunning("running"), true);
  assert.equal(watermarkLooksQueued("queued"), true);
  assert.equal(classifyWatermarkJob("in_progress", ""), "running");
  assert.equal(classifyWatermarkJob("pending", ""), "queued");
  assert.equal(classifyWatermarkJob("success", ""), "success");
});

test("row count and delta labels stay coach-readable", function () {
  assert.equal(formatRowCount(12481), "12,481");
  assert.equal(formatRowCount(null), "—");
  assert.equal(formatRowDelta(32), "Δ +32");
  assert.equal(formatRowDelta(-8), "Δ −8");
  assert.equal(formatRowDelta(0), "Δ 0");
  assert.equal(formatRowDelta(null), "");
});

test("snapshot payload round-trips table counts for deltas", function () {
  const payload = snapshotPayloadFromDomains([
    {
      id: "invoices",
      label: "Invoices",
      status: "fresh",
      lastSuccess: null,
      asOf: null,
      missing: false,
      note: "",
      tables: [
        { table: "nte_invoice_h", present: true, rows: 100, delta: null, error: null },
        { table: "nte_invoice_d", present: true, rows: 400, delta: null, error: null },
      ],
      rowTotal: 500,
      rowDelta: null,
    },
  ]);
  const counts = previousCountsFromSnapshot(payload);
  assert.equal(counts && counts["nte_invoice_h"], 100);
  assert.equal(counts && counts["nte_invoice_d"], 400);
  assert.equal(countsChanged(counts, { "nte_invoice_h": 100, "nte_invoice_d": 400 }), false);
  assert.equal(countsChanged(counts, { "nte_invoice_h": 120, "nte_invoice_d": 400 }), true);
  assert.equal(shouldWriteSnapshot({ previousCapturedAt: null, countsChanged: false }), true);
  assert.equal(
    shouldWriteSnapshot({
      previousCapturedAt: "2026-09-19T12:00:00.000Z",
      now: new Date("2026-09-19T12:10:00.000Z"),
      countsChanged: false,
    }),
    false
  );
  assert.equal(
    shouldWriteSnapshot({
      previousCapturedAt: "2026-09-19T12:00:00.000Z",
      now: new Date("2026-09-19T12:10:00.000Z"),
      countsChanged: true,
    }),
    true
  );
});

test("loadImportHealth marks invoices fresh with counts and inventory partial when a sibling is missing", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [{ table_name: "nte_invoice_h" }, { table_name: "nte_invoice_d" }, { table_name: "nte_inventory_value" }];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "inv_date", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_inventory_value", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_inventory_value", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_invoice_h") >= 0) return [{ n: 120 }];
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_invoice_d") >= 0) return [{ n: 480 }];
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_inventory_value") >= 0) return [{ n: 900 }];
    if (text.indexOf("nte_invoice_h") >= 0 && text.indexOf("loaded_at") >= 0) return [{ stamp: "2026-09-19T06:00:00.000Z" }];
    if (text.indexOf("nte_inventory_value") >= 0 && text.indexOf("loaded_at") >= 0) {
      return [{ stamp: "2026-09-19T06:02:00.000Z" }];
    }
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-19T10:00:00.000Z"),
    previousCounts: { "nte_invoice_h": 100, "nte_invoice_d": 470 },
  });
  const invoices = report.domains.find(function (row) {
    return row.id === "invoices";
  });
  const inventory = report.domains.find(function (row) {
    return row.id === "inventory";
  });
  assert.equal(invoices && invoices.status, "fresh");
  assert.equal(invoices && invoices.tables[0].rows, 120);
  assert.equal(invoices && invoices.tables[0].delta, 20);
  assert.equal(inventory && inventory.status, "partial");
  assert.equal(report.overallStatus, "partial");
  assert.equal(report.jobState, "success");
  assert.doesNotMatch(report.sourceSummary, /Hermes/i);
  assert.doesNotMatch(JSON.stringify(report.domains), /commission/i);
});

function invoiceOnlyQuery(stamp: string, extraTables?: Record<string, unknown>[]): ImportHealthQueryFn {
  return async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      const tables = [{ table_name: "nte_invoice_h" }, { table_name: "nte_invoice_d" }];
      if (extraTables) {
        for (let i = 0; i < extraTables.length; i++) tables.push(extraTables[i] as { table_name: string });
      }
      return tables;
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      const cols = [
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "tenant_id", data_type: "text" },
      ];
      return cols;
    }
    if (text.indexOf("COUNT(*)") >= 0) return [{ n: 10 }];
    if (text.indexOf("loaded_at") >= 0) return [{ stamp: stamp }];
    return [];
  };
}

test("last success older than 24 hours is stale", async function () {
  const report = await loadImportHealth({
    companyTag: "yb",
    query: invoiceOnlyQuery("2026-09-18T10:00:00.000Z"),
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  assert.equal(report.stale, true);
  assert.equal(report.overallStatus, "stale");
  assert.equal(report.jobState, "success");
  assert.equal(report.thresholds.lastSuccessHours, 24);
  assert.equal(report.thresholds.runningHours, 3);
});

test("book-through as-of date alone is not Fresh", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [{ table_name: "nte_invoice_h" }, { table_name: "nte_invoice_d" }];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_invoice_h", column_name: "inv_date", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("COUNT(*)") >= 0) return [{ n: 10 }];
    if (text.indexOf("inv_date") >= 0) return [{ stamp: "2026-09-19" }];
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-19T16:00:00.000Z"),
  });
  const invoices = report.domains.find(function (row) {
    return row.id === "invoices";
  });
  assert.equal(report.sourceMode, "as-of-fallback");
  assert.equal(report.stale, true);
  assert.equal(report.overallStatus, "stale");
  assert.equal(invoices && invoices.status, "stale");
  assert.equal(invoices && invoices.lastSuccess && invoices.lastSuccess.kind, "as-of");
});

test("watermark running longer than 3 hours is stale and recent running stays running", async function () {
  const runningQuery: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [{ table_name: "nte_sync_log" }, { table_name: "nte_invoice_h" }, { table_name: "nte_invoice_d" }];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_sync_log", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_sync_log", column_name: "status", data_type: "text" },
        { table_name: "nte_sync_log", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
      ];
    }
    if (text.indexOf("nte_sync_log") >= 0 && text.indexOf("status") >= 0) {
      return [{ status: "running", stamp: "2026-09-19T06:00:00.000Z" }];
    }
    if (text.indexOf("COUNT(*)") >= 0) return [{ n: 10 }];
    if (text.indexOf("loaded_at") >= 0) return [{ stamp: "2026-09-19T10:00:00.000Z" }];
    return [];
  };
  const staleRun = await loadImportHealth({
    companyTag: "yb",
    query: runningQuery,
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  assert.equal(staleRun.jobState, "running");
  assert.equal(staleRun.overallStatus, "stale");
  assert.equal(staleRun.runningStaleHours, 3);

  const liveQuery: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("nte_sync_log") >= 0 && text.indexOf("status") >= 0) {
      return [{ status: "running", stamp: "2026-09-19T11:30:00.000Z" }];
    }
    return runningQuery(text);
  };
  const live = await loadImportHealth({
    companyTag: "yb",
    query: liveQuery,
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  assert.equal(live.jobState, "running");
  assert.equal(live.overallStatus, "running");
});

test("failed watermark sets jobState failed and lastFail", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [{ table_name: "nte_sync_log" }, { table_name: "nte_invoice_h" }];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_sync_log", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_sync_log", column_name: "status", data_type: "text" },
        { table_name: "nte_sync_log", column_name: "error", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("nte_sync_log") >= 0) {
      return [{ status: "failed", detail: "timeout", stamp: "2026-09-19T08:00:00.000Z" }];
    }
    if (text.indexOf("COUNT(*)") >= 0) return [{ n: 4 }];
    if (text.indexOf("loaded_at") >= 0) return [{ stamp: "2026-09-19T07:00:00.000Z" }];
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-19T10:00:00.000Z"),
  });
  assert.equal(report.jobState, "failed");
  assert.equal(report.overallStatus, "failed");
  assert.ok(report.lastFail);
  assert.equal(report.lastFail && report.lastFail.summary, "failed");
  assert.match(report.lastFail && report.lastFail.source ? report.lastFail.source : "", /nte_sync_log/);
});

test("running uses started_at for the 3 hour stale window", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [{ table_name: "job_log" }, { table_name: "nte_invoice_h" }, { table_name: "nte_invoice_d" }];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "job_log", column_name: "started_at", data_type: "timestamp with time zone" },
        { table_name: "job_log", column_name: "status", data_type: "text" },
        { table_name: "job_log", column_name: "job_name", data_type: "text" },
        { table_name: "job_log", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
      ];
    }
    if (text.indexOf("job_log") >= 0 && text.indexOf("status") >= 0) {
      return [{ status: "running", started: "2026-09-19T06:00:00.000Z", job_name: "invoices" }];
    }
    if (text.indexOf("COUNT(*)") >= 0) return [{ n: 10 }];
    if (text.indexOf("loaded_at") >= 0) return [{ stamp: "2026-09-19T10:00:00.000Z" }];
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  assert.equal(report.jobState, "running");
  assert.equal(report.overallStatus, "stale");
  const invoices = report.domains.find(function (row) {
    return row.id === "invoices";
  });
  assert.equal(invoices && invoices.status, "stale");
});

test("queued job log sets jobState queued", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [{ table_name: "sync_job" }, { table_name: "nte_invoice_h" }, { table_name: "nte_invoice_d" }];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "sync_job", column_name: "queued_at", data_type: "timestamp with time zone" },
        { table_name: "sync_job", column_name: "status", data_type: "text" },
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("sync_job") >= 0) {
      return [{ status: "queued", queued: "2026-09-19T11:50:00.000Z" }];
    }
    if (text.indexOf("COUNT(*)") >= 0) return [{ n: 4 }];
    if (text.indexOf("loaded_at") >= 0) return [{ stamp: "2026-09-19T10:00:00.000Z" }];
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  assert.equal(report.jobState, "queued");
  assert.equal(report.overallStatus, "queued");
});

test("job helpers classify lifecycle, running-stale, and extract fallback", function () {
  assert.equal(classifyLifecycleStatus("in_progress"), "running");
  assert.equal(classifyLifecycleStatus("enqueued"), "queued");
  assert.equal(
    inferLifecycleFromRow({
      status: null,
      startedAt: "2026-09-19T11:00:00.000Z",
      finishedAt: null,
      queuedAt: null,
      failedAt: null,
      error: null,
      loadedAt: null,
    }),
    "running"
  );
  assert.equal(isJobRunningStale("2026-09-19T06:00:00.000Z", new Date("2026-09-19T12:00:00.000Z")), true);
  assert.equal(isJobRunningStale("2026-09-19T11:30:00.000Z", new Date("2026-09-19T12:00:00.000Z")), false);
  assert.equal(isJobRunningStale("2026-09-17", new Date("2026-09-19T12:00:00.000Z")), true);
  assert.equal(matchJobToDomain("invoice extract"), "invoices");
  assert.equal(matchJobToDomain("customer extract"), "crm-inform");
  assert.notEqual(matchJobToDomain("customer extract"), "customers");
  assert.equal(
    inferJobStateFromExtract({ jobState: "unknown", overallKind: "load", overallIso: "2026-09-19T10:00:00.000Z" }),
    "success"
  );
  assert.equal(
    inferJobStateFromExtract({ jobState: "unknown", overallKind: "as-of", overallIso: "2026-09-18" }),
    "unknown"
  );
});

test("live freshness payload satisfies the UI contract and never sets mock", async function () {
  const report = await loadImportHealth({
    companyTag: "yb",
    query: invoiceOnlyQuery("2026-09-19T10:00:00.000Z"),
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  const payload = toImportHealthUiPayload(
    {
      timezone: report.timezone,
      overall: report.overall,
      overallStatus: report.overallStatus,
      jobState: report.jobState,
      lastFail: report.lastFail,
      stale: report.stale,
      staleHours: report.staleHours,
      runningStaleHours: report.runningStaleHours,
      thresholds: report.thresholds,
      domains: report.domains,
      errors: report.errors,
      recon: { summary: "ok", checks: [], partialDomainIds: [] },
      dollarRecon: { summary: "", toleranceCents: 0, rows: [] },
      sourceMode: report.sourceMode,
      sourceSummary: report.sourceSummary,
      snapshotAt: report.snapshotAt,
      snapshotNote: report.snapshotNote,
    },
    "Mike's Supply House"
  );
  assert.equal(isImportHealthUiPayload(payload), true);
  assert.equal(payload.mock, undefined);
  assert.equal(payload.jobState, "success");
  assert.equal(payload.thresholds.lastSuccessHours, 24);
  assert.equal(payload.thresholds.runningHours, 3);
  assert.equal(payload.tenantLabel, "Mike's Supply House");
  assert.ok(Array.isArray(payload.recon.checks));
  assert.ok(Array.isArray(payload.dollarRecon.rows));
  assert.equal(payload.dollarRecon.toleranceCents, 0);
  assert.equal(payload.products.bi.status, "fresh");
  assert.equal(payload.products.crm.status, "not_licensed");
  assert.equal(
    payload.domains.some(function (row) {
      return row.id === "customers";
    }),
    false
  );
});

test("loadImportHealth marks Purchasing Partial when this tenant has 0 nte_po_receipts rows", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [
        { table_name: "nte_invoice_h" },
        { table_name: "nte_invoice_d" },
        { table_name: "nte_po_h" },
        { table_name: "nte_po_d" },
        { table_name: "nte_po_receipts" },
      ];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_po_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_po_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_po_d", column_name: "PO#", data_type: "text" },
        { table_name: "nte_po_d", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_po_receipts", column_name: "rec_date", data_type: "text" },
        { table_name: "nte_po_receipts", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_po_receipts") >= 0) return [{ n: 0 }];
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_po_h") >= 0) return [{ n: 12116 }];
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_po_d") >= 0) return [{ n: 51055 }];
    if (text.indexOf("COUNT(*)") >= 0) return [{ n: 100 }];
    if (text.indexOf("loaded_at") >= 0) return [{ stamp: "2026-09-19T10:00:00.000Z" }];
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  const purchasing = report.domains.find(function (row) {
    return row.id === "purchasing";
  });
  const invoices = report.domains.find(function (row) {
    return row.id === "invoices";
  });
  assert.equal(purchasing && purchasing.status, "partial");
  assert.equal(summarizeHealth(purchasing && purchasing.status ? purchasing.status : "fresh"), "Partial");
  assert.match(purchasing && purchasing.note ? purchasing.note : "", /No receipt data loaded/);
  assert.equal(invoices && invoices.status, "fresh");
  assert.equal(report.products.bi.status, "partial");
});

test("loadImportHealth keeps Purchasing Healthy when receipt rows landed", async function () {
  const query: ImportHealthQueryFn = async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [
        { table_name: "nte_invoice_h" },
        { table_name: "nte_invoice_d" },
        { table_name: "nte_po_h" },
        { table_name: "nte_po_d" },
        { table_name: "nte_po_receipts" },
      ];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_po_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_po_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_po_d", column_name: "PO#", data_type: "text" },
        { table_name: "nte_po_d", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_po_receipts", column_name: "rec_date", data_type: "text" },
        { table_name: "nte_po_receipts", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_po_receipts") >= 0) return [{ n: 80 }];
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_po_h") >= 0) return [{ n: 12116 }];
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_po_d") >= 0) return [{ n: 51055 }];
    if (text.indexOf("COUNT(*)") >= 0) return [{ n: 100 }];
    if (text.indexOf("loaded_at") >= 0) return [{ stamp: "2026-09-19T10:00:00.000Z" }];
    return [];
  };
  const report = await loadImportHealth({
    companyTag: "yb",
    query: query,
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  const purchasing = report.domains.find(function (row) {
    return row.id === "purchasing";
  });
  assert.equal(purchasing && purchasing.status, "fresh");
  assert.doesNotMatch(purchasing && purchasing.note ? purchasing.note : "", /No receipt data loaded/);
});

test("loadImportHealth stays off CREATE and nte ALTER", function () {
  const lib = read("app/lib/importHealth.ts");
  const jobs = read("app/lib/importHealthJobs.ts");
  const recon = read("app/lib/importRecon.ts");
  const dollar = read("app/lib/importDollarRecon.ts");
  const load = read("app/lib/importHealthLoad.ts");
  const products = read("app/lib/importHealthProducts.ts");
  assert.doesNotMatch(lib, /CREATE TABLE/);
  assert.doesNotMatch(products, /CREATE TABLE/);
  assert.doesNotMatch(products, /ALTER TABLE/);
  assert.doesNotMatch(lib, /ALTER TABLE/);
  assert.doesNotMatch(jobs, /CREATE TABLE/);
  assert.doesNotMatch(jobs, /ALTER TABLE/);
  assert.doesNotMatch(recon, /CREATE TABLE/);
  assert.doesNotMatch(recon, /ALTER TABLE/);
  assert.doesNotMatch(dollar, /CREATE TABLE/);
  assert.doesNotMatch(dollar, /ALTER TABLE/);
  assert.doesNotMatch(dollar, /ALTER\s+TABLE/);
  assert.doesNotMatch(dollar, /ADD\s+COLUMN/);
  assert.doesNotMatch(load, /ALTER TABLE/);
  assert.match(read("app/lib/importHealthPayload.ts"), /Never sets mock/);
  assert.doesNotMatch(read("app/lib/importHealthPayload.ts"), /ALTER TABLE/);
  assert.match(read("app/lib/importHealthStore.ts"), /SELECT 1 FROM public\.import_health_snapshots LIMIT 0/);
  assert.match(read("app/lib/importHealthStore.ts"), /CREATE TABLE IF NOT EXISTS public\.import_health_snapshots/);
});

function emptyCrmQuery(): ImportHealthQueryFn {
  return async function (text) {
    if (text.indexOf("information_schema.tables") >= 0) {
      return [
        { table_name: "nte_invoice_h" },
        { table_name: "nte_invoice_d" },
        { table_name: "nte_customer" },
        { table_name: "nte_contacts" },
      ];
    }
    if (text.indexOf("information_schema.columns") >= 0) {
      return [
        { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
        { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
        { table_name: "nte_invoice_d", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_customer", column_name: "cust_num", data_type: "text" },
        { table_name: "nte_customer", column_name: "tenant_id", data_type: "text" },
        { table_name: "nte_contacts", column_name: "nte_customer_id", data_type: "text" },
        { table_name: "nte_contacts", column_name: "tenant_id", data_type: "text" },
      ];
    }
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_customer") >= 0) return [{ n: 0 }];
    if (text.indexOf("COUNT(*)") >= 0 && text.indexOf("nte_contacts") >= 0) return [{ n: 0 }];
    if (text.indexOf("COUNT(*)") >= 0) return [{ n: 40 }];
    if (text.indexOf("loaded_at") >= 0) return [{ stamp: "2026-09-19T10:00:00.000Z" }];
    return [];
  };
}

test("product summaries keep CRM not-licensed and not-configured distinct from failed", function () {
  assert.equal(summarizeProduct("not_licensed"), "Not licensed");
  assert.equal(summarizeProduct("not_configured"), "Not configured");
  assert.equal(summarizeProduct("failed"), "Failed");
  assert.equal(summarizeProduct("fresh"), "Healthy");
  assert.equal(classifyBiProduct("fresh").label, "Ask Mike BI");
  assert.equal(classifyBiProduct("partial").summary, "Partial");
  const unlicensed = classifyCrmProduct({ licensed: false, configured: false });
  assert.equal(unlicensed.status, "not_licensed");
  assert.equal(unlicensed.activated, false);
  const unconfigured = classifyCrmProduct({ licensed: true, configured: false });
  assert.equal(unconfigured.status, "not_configured");
  assert.equal(unconfigured.activated, false);
  const failed = classifyCrmProduct({
    licensed: true,
    configured: true,
    present: true,
    domainStatus: "failed",
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.activated, true);
});

test("empty CRM INFORM does not fail BI or overall when CRM is not licensed", async function () {
  const report = await loadImportHealth({
    companyTag: "yb",
    query: invoiceOnlyQuery("2026-09-19T10:00:00.000Z"),
    crmQuery: emptyCrmQuery(),
    crmLicensed: false,
    crmConfigured: true,
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  assert.equal(report.products.bi.status, "fresh");
  assert.equal(report.products.bi.summary, "Healthy");
  assert.equal(report.products.crm.status, "not_licensed");
  assert.equal(report.products.crm.activated, false);
  assert.equal(report.overallStatus, "fresh");
  assert.equal(
    report.domains.some(function (row) {
      return row.id === "crm-inform";
    }),
    false
  );
});

test("empty CRM INFORM does not fail BI or overall when CRM is not configured", async function () {
  const report = await loadImportHealth({
    companyTag: "yb",
    query: invoiceOnlyQuery("2026-09-19T10:00:00.000Z"),
    crmQuery: emptyCrmQuery(),
    crmLicensed: true,
    crmConfigured: false,
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  assert.equal(report.products.bi.status, "fresh");
  assert.equal(report.products.crm.status, "not_configured");
  assert.equal(report.products.crm.activated, false);
  assert.equal(report.overallStatus, "fresh");
});

test("empty CRM INFORM fails CRM and overall only when CRM is licensed and configured", async function () {
  const report = await loadImportHealth({
    companyTag: "yb",
    query: invoiceOnlyQuery("2026-09-19T10:00:00.000Z"),
    crmQuery: emptyCrmQuery(),
    crmLicensed: true,
    crmConfigured: true,
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  assert.equal(report.products.bi.status, "fresh");
  assert.equal(report.products.crm.status, "failed");
  assert.equal(report.products.crm.activated, true);
  assert.equal(report.overallStatus, "failed");
  const crm = report.domains.find(function (row) {
    return row.id === "crm-inform";
  });
  assert.equal(crm && crm.status, "failed");
});

test("page loader skips CRM INFORM when the tenant is not licensed", function () {
  const load = read("app/lib/importHealthLoad.ts");
  assert.match(load, /crmQuery = crmLicensed \? liveCrmQuery : null/);
  assert.match(load, /loadTenantProductFlags/);
  assert.match(load, /crmLicensed/);
});

test("count and CRM Inform probe failures keep SQL out of errors[].detail and the UI payload", async function () {
  const sentinel = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
  const original = console.error;
  console.error = function () {};
  try {
    const counted = await countTableRows({
      query: async function () {
        throw new Error(sentinel);
      },
      table: "nte_invoice_h",
      tenantCol: "tenant_id",
      companyTag: "yb",
    });
    assert.equal(counted.rows, null);
    assert.ok(counted.error);
    assert.equal(String(counted.error).indexOf("does not exist") < 0, true);
    assert.equal(String(counted.error).indexOf("SELECT") < 0, true);
    assert.equal(publicImportHealthDetail(new Error(sentinel)).indexOf("SELECT") < 0, true);
    assert.equal(publicImportHealthDetail(new Error(sentinel)), "missing_relation");
    assert.equal(publicImportHealthDetail("missing_relation:nte_invoice_h"), "missing_relation");
    assert.equal(publicImportHealthDetail("permission_denied:morning_brief_settings"), "permission_denied");
    assert.equal(String(publicImportHealthDetail("missing_relation:nte_invoice_h")).indexOf("nte_invoice_h") < 0, true);
    assert.equal(String(publicImportHealthDetail("permission_denied:crm_activities")).indexOf("crm_activities") < 0, true);

    const query: ImportHealthQueryFn = async function (text) {
      if (text.indexOf("information_schema.tables") >= 0) {
        return [{ table_name: "nte_invoice_h" }, { table_name: "nte_invoice_d" }];
      }
      if (text.indexOf("information_schema.columns") >= 0) {
        return [
          { table_name: "nte_invoice_h", column_name: "loaded_at", data_type: "timestamp with time zone" },
          { table_name: "nte_invoice_h", column_name: "tenant_id", data_type: "text" },
          { table_name: "nte_invoice_d", column_name: "INVOICE#", data_type: "text" },
          { table_name: "nte_invoice_d", column_name: "tenant_id", data_type: "text" },
        ];
      }
      if (text.indexOf("COUNT(*)") >= 0) throw new Error(sentinel);
      return [];
    };
    const crmQuery: ImportHealthQueryFn = async function () {
      throw new Error("permission denied for table users GRANT SELECT");
    };
    const report = await loadImportHealth({
      companyTag: "yb",
      query: query,
      crmQuery: crmQuery,
      crmLicensed: true,
      crmConfigured: true,
      now: new Date("2026-09-19T12:00:00.000Z"),
    });
    const dumped = JSON.stringify(report);
    assert.equal(dumped.indexOf("does not exist") < 0, true);
    assert.equal(dumped.indexOf("SELECT") < 0, true);
    assert.equal(dumped.indexOf("GRANT") < 0, true);
    assert.equal(dumped.indexOf("permission denied for table") < 0, true);
    assert.ok(report.errors.length >= 1);
    for (let i = 0; i < report.errors.length; i++) {
      const detail = String(report.errors[i].detail || "");
      assert.equal(detail.indexOf("does not exist") < 0, true);
      assert.equal(detail.indexOf("SELECT") < 0, true);
      assert.ok(detail === IMPORT_HEALTH_COUNT_PUBLIC || /^(missing_relation|permission_denied|timeout|connection|setup_error)/.test(detail) || detail === "Could not read CRM Inform tables.");
    }
    const payload = toImportHealthUiPayload(
      {
        timezone: report.timezone,
        overall: report.overall,
        overallStatus: report.overallStatus,
        jobState: report.jobState,
        lastFail: report.lastFail,
        stale: report.stale,
        staleHours: report.staleHours,
        runningStaleHours: report.runningStaleHours,
        thresholds: report.thresholds,
        domains: report.domains,
        errors: report.errors,
        recon: { summary: "ok", checks: [], partialDomainIds: [] },
        dollarRecon: { summary: "", toleranceCents: 0, rows: [] },
        sourceMode: report.sourceMode,
        sourceSummary: report.sourceSummary,
        snapshotAt: report.snapshotAt,
        snapshotNote: report.snapshotNote,
      },
      "Mike's Supply House"
    );
    const ui = JSON.stringify(payload);
    assert.equal(isImportHealthUiPayload(payload), true);
    assert.equal(ui.indexOf("does not exist") < 0, true);
    assert.equal(ui.indexOf("SELECT") < 0, true);
    assert.equal(ui.indexOf("GRANT") < 0, true);

    const page = await loadImportHealthPage({
      companyTag: "yb",
      query: query,
      crmQuery: crmQuery,
      crmLicensed: true,
      now: new Date("2026-09-19T12:00:00.000Z"),
      persist: false,
    });
    const loader = JSON.stringify(page.errors);
    assert.equal(loader.indexOf("does not exist") < 0, true);
    assert.equal(loader.indexOf("SELECT") < 0, true);
    assert.equal(loader.indexOf("permission denied for table") < 0, true);
  } finally {
    console.error = original;
  }
});

test("Workspace Import health stays on the Data freshness route", function () {
  const workspace = NAV_SECTIONS.find(function (section) {
    return section.id === SETTINGS_TAB_ID;
  });
  if (!workspace) throw new Error("missing Workspace");
  const freshness = workspace.subtabs.find(function (tab) {
    return tab.path === "/settings/freshness";
  });
  assert.ok(freshness);
  assert.equal(freshness.name, "Data Freshness");
});
