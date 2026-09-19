/**
 * Import / sync pipeline health for Workspace (pairs with Data freshness / import-health UI).
 *
 * There is no first-class import_job table in WebAppData. This module:
 *   1. Reads watermark / sync_log / etl_run tables when information_schema finds them
 *   2. Classifies last success, last failure, running, queued from status + timestamp columns
 *   3. Falls back to Inform NTE domain load stamps from dataFreshness.ts
 *
 * Reads only. Never CREATE/ALTER (especially never NTE_*).
 *
 * Stale rules (see PR for UI contract):
 *   - Last success older than IMPORT_HEALTH_STALE_HOURS (36, same as FRESHNESS_STALE_HOURS)
 *   - A running job older than IMPORT_JOB_RUNNING_STALE_MINUTES (180)
 *   - Date-only YYYY-MM-DD stamps are never stale (same as isStaleLoad)
 *   - as-of business dates never count as a successful extract load
 */

import {
  FRESHNESS_DOMAINS,
  FRESHNESS_STALE_HOURS,
  FRESHNESS_TZ,
  isStaleLoad,
  isWatermarkTableName,
  listWatermarkTables,
  loadDataFreshness,
  makeStamp,
  pickNamedColumn,
  pickTenantColumn,
  pickWatermarkStampColumn,
  quoteIdent,
  quoteRelation,
  type FreshnessDomainRow,
  type FreshnessQueryFn,
  type FreshnessReport,
  type FreshnessStamp,
  type SchemaColumn,
} from "./dataFreshness";

export const IMPORT_HEALTH_STALE_HOURS = FRESHNESS_STALE_HOURS;
export const IMPORT_JOB_RUNNING_STALE_MINUTES = 180;

export type ImportJobLifecycle = "success" | "failed" | "running" | "queued" | "unknown";
export type ImportHealthStatus = "fresh" | "stale" | "failed" | "partial";
export type ImportJobStaleReason = "last-success-old" | "running-too-long";
export type ImportHealthSourceMode = "job-log" | "watermark" | "load-column" | "as-of-fallback" | "empty";

export type ImportHealthError = {
  source: string;
  summary: string;
  status: string;
  detail: string;
  /** Alias of summary — older callers / docs. */
  message?: string;
};

export type ImportHealthTableCount = {
  table: string;
  present: boolean;
  rows: number | null;
  delta: number | null;
  error: string | null;
};

export type ImportJobRow = {
  id: string;
  label: string;
  sourceTable: string | null;
  lifecycle: ImportJobLifecycle;
  health: ImportHealthStatus;
  lastSuccess: FreshnessStamp | null;
  lastFailure: FreshnessStamp | null;
  startedAt: FreshnessStamp | null;
  queuedAt: FreshnessStamp | null;
  runningForMinutes: number | null;
  stale: boolean;
  staleReason: ImportJobStaleReason | null;
  error: string | null;
  note: string;
};

export type ImportHealthDomainRow = {
  id: string;
  label: string;
  status: ImportHealthStatus;
  lifecycle: ImportJobLifecycle;
  /** Same as lastSuccess — current Workspace freshness cards read `stamp`. */
  stamp: FreshnessStamp | null;
  lastSuccess: FreshnessStamp | null;
  lastFailure: FreshnessStamp | null;
  asOf: FreshnessStamp | null;
  stale: boolean;
  missing: boolean;
  note: string;
  tables: ImportHealthTableCount[];
  rowTotal: number | null;
  rowDelta: number | null;
};

export type ImportHealthOverall = {
  health: ImportHealthStatus;
  lifecycle: ImportJobLifecycle;
  lastSuccess: FreshnessStamp | null;
  lastFailure: FreshnessStamp | null;
  runningCount: number;
  queuedCount: number;
  failedCount: number;
  staleCount: number;
  stale: boolean;
};

export type ImportHealthReport = {
  timezone: string;
  checkedAt: string;
  staleHours: number;
  runningStaleMinutes: number;
  overall: ImportHealthOverall;
  jobs: ImportJobRow[];
  domains: ImportHealthDomainRow[];
  errors: ImportHealthError[];
  sourceMode: ImportHealthSourceMode;
  sourceSummary: string;
};

export const JOB_STATUS_CANDIDATES = ["status", "state", "result", "job_status", "run_status", "outcome"];
export const JOB_NAME_CANDIDATES = [
  "job_name",
  "job_type",
  "pipeline",
  "extract_name",
  "domain",
  "name",
  "source",
  "table_name",
];
export const JOB_STARTED_CANDIDATES = ["started_at", "start_ts", "started", "begin_at", "running_at"];
export const JOB_FINISHED_CANDIDATES = ["finished_at", "completed_at", "ended_at", "end_ts", "finished"];
export const JOB_QUEUED_CANDIDATES = ["queued_at", "enqueued_at", "submitted_at", "created_at"];
export const JOB_ERROR_CANDIDATES = ["error", "error_message", "last_error", "fail_reason", "message"];
export const JOB_FAILED_AT_CANDIDATES = ["failed_at", "error_at"];

const SUCCESS_STATUS = ["success", "succeeded", "ok", "completed", "complete", "done", "finished", "pass", "passed"];
const FAILED_STATUS = ["fail", "failed", "error", "errored", "failure", "fatal"];
const RUNNING_STATUS = ["running", "in_progress", "started", "active", "processing", "executing"];
const QUEUED_STATUS = ["queued", "pending", "waiting", "scheduled", "new", "enqueued"];

const HEALTH_RANK: Record<ImportHealthStatus, number> = {
  failed: 0,
  partial: 1,
  stale: 2,
  fresh: 3,
};

type TableCols = Record<string, SchemaColumn[]>;

function asRows(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw as Record<string, unknown>[];
  if (raw && typeof raw === "object" && Array.isArray((raw as { rows?: unknown[] }).rows)) {
    return (raw as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

async function runSql(info: { text: string; params?: unknown[] }) {
  const db = await import("./db");
  const sql = db.getSql() as { query?: (q: string, p?: unknown[]) => Promise<unknown> } & ((
    q: string,
    p?: unknown[]
  ) => Promise<unknown>);
  const result =
    typeof sql.query === "function" ? await sql.query(info.text, info.params || []) : await sql(info.text, info.params || []);
  return asRows(result);
}

async function execQuery(query: FreshnessQueryFn | undefined, text: string, params?: unknown[]) {
  if (query) return asRows(await query(text, params || []));
  return runSql({ text: text, params: params });
}

function colNames(cols: SchemaColumn[]) {
  const out: string[] = [];
  for (let i = 0; i < cols.length; i++) out.push(cols[i].name);
  return out;
}

function tablesByName(columns: SchemaColumn[]): TableCols {
  const map: TableCols = {};
  for (let i = 0; i < columns.length; i++) {
    const table = columns[i].table;
    if (!map[table]) map[table] = [];
    map[table].push(columns[i]);
  }
  return map;
}

function laterIso(a: string | null, b: string | null) {
  if (!a) return b;
  if (!b) return a;
  return b > a ? b : a;
}

function laterStamp(a: FreshnessStamp | null, b: FreshnessStamp | null) {
  if (!a) return b;
  if (!b) return a;
  return laterIso(a.iso, b.iso) === b.iso ? b : a;
}

function minutesBetween(iso: string | null, now: Date) {
  if (!iso || /^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return Math.floor((now.getTime() - d.getTime()) / 60000);
}

function cell(row: Record<string, unknown>, name: string | null) {
  if (!name) return null;
  if (row[name] != null) return row[name];
  const lower = name.toLowerCase();
  const keys = Object.keys(row);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === lower) return row[keys[i]];
  }
  return null;
}

function textCell(row: Record<string, unknown>, name: string | null) {
  const value = cell(row, name);
  if (value == null) return null;
  const t = String(value).trim();
  return t ? t : null;
}

export function normalizeStatusToken(raw: unknown) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function classifyLifecycleStatus(raw: unknown): ImportJobLifecycle | null {
  const token = normalizeStatusToken(raw);
  if (!token) return null;
  if (SUCCESS_STATUS.indexOf(token) >= 0) return "success";
  if (FAILED_STATUS.indexOf(token) >= 0) return "failed";
  if (RUNNING_STATUS.indexOf(token) >= 0) return "running";
  if (QUEUED_STATUS.indexOf(token) >= 0) return "queued";
  return null;
}

export function isRunningTooLong(
  startedIso: string | null,
  now = new Date(),
  minutes = IMPORT_JOB_RUNNING_STALE_MINUTES
) {
  const elapsed = minutesBetween(startedIso, now);
  if (elapsed == null) return false;
  return elapsed > minutes;
}

export function worstHealth(statuses: ImportHealthStatus[]) {
  let out: ImportHealthStatus = "fresh";
  for (let i = 0; i < statuses.length; i++) {
    if (HEALTH_RANK[statuses[i]] < HEALTH_RANK[out]) out = statuses[i];
  }
  return out;
}

export function classifyJobHealth(opts: {
  lifecycle: ImportJobLifecycle;
  lastSuccessIso: string | null;
  runningStartedIso?: string | null;
  now?: Date;
}): { health: ImportHealthStatus; stale: boolean; staleReason: ImportJobStaleReason | null } {
  const now = opts.now || new Date();
  if (opts.lifecycle === "failed") {
    return { health: "failed", stale: false, staleReason: null };
  }
  if (opts.lifecycle === "running" && isRunningTooLong(opts.runningStartedIso || null, now)) {
    return { health: "stale", stale: true, staleReason: "running-too-long" };
  }
  if (isStaleLoad(opts.lastSuccessIso, now, IMPORT_HEALTH_STALE_HOURS)) {
    return { health: "stale", stale: true, staleReason: "last-success-old" };
  }
  return { health: "fresh", stale: false, staleReason: null };
}

export function overallHealthFromJobs(
  jobs: Array<{ health?: ImportHealthStatus; status?: ImportHealthStatus; missing?: boolean }>
) {
  const statuses: ImportHealthStatus[] = [];
  for (let i = 0; i < jobs.length; i++) {
    if (jobs[i].missing) continue;
    const status = jobs[i].health || jobs[i].status;
    if (status) statuses.push(status);
  }
  if (!statuses.length) return "failed";
  const hasFailed = statuses.indexOf("failed") >= 0;
  const hasStale = statuses.indexOf("stale") >= 0;
  const hasFresh = statuses.indexOf("fresh") >= 0;
  const hasPartial = statuses.indexOf("partial") >= 0;
  if (hasFailed && (hasFresh || hasStale || hasPartial)) return "partial";
  if (hasFailed) return "failed";
  if (hasPartial) return "partial";
  if (hasStale && hasFresh) return "partial";
  if (hasStale) return "stale";
  return "fresh";
}

export function inferLifecycleFromRow(opts: {
  status: ImportJobLifecycle | null;
  startedAt: string | null;
  finishedAt: string | null;
  queuedAt: string | null;
  failedAt: string | null;
  error: string | null;
  loadedAt: string | null;
}): ImportJobLifecycle {
  if (opts.status) return opts.status;
  if (opts.startedAt && (!opts.finishedAt || opts.startedAt > opts.finishedAt)) return "running";
  if (opts.failedAt && (!opts.finishedAt || opts.failedAt >= opts.finishedAt)) return "failed";
  if (opts.error && !opts.finishedAt && !opts.loadedAt) return "failed";
  if (opts.finishedAt || opts.loadedAt) return "success";
  if (opts.queuedAt) return "queued";
  if (opts.error) return "failed";
  return "unknown";
}

export function rowEventAt(opts: {
  lifecycle: ImportJobLifecycle;
  startedAt: string | null;
  finishedAt: string | null;
  queuedAt: string | null;
  failedAt: string | null;
  loadedAt: string | null;
}) {
  if (opts.lifecycle === "running") return opts.startedAt || opts.loadedAt;
  if (opts.lifecycle === "queued") return opts.queuedAt || opts.loadedAt;
  if (opts.lifecycle === "failed") return opts.failedAt || opts.finishedAt || opts.loadedAt;
  return opts.finishedAt || opts.loadedAt || opts.startedAt || opts.queuedAt;
}

export function matchJobToDomain(name: string) {
  const n = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  if (!n) return null;
  if (n.indexOf("invoice") >= 0) return "invoices";
  if (n.indexOf("openar") >= 0 || n.indexOf("accountingopenar") >= 0 || n === "ar") return "ar";
  if (n.indexOf("openap") >= 0 || n.indexOf("accountingopenap") >= 0 || n === "ap") return "ap";
  if (n.indexOf("inventory") >= 0) return "inventory";
  if (n.indexOf("customer") >= 0) return "customers";
  if (n.indexOf("openorder") >= 0 || n.indexOf("nte_so") >= 0 || n.indexOf("ntesoh") >= 0 || n === "so") return "open-orders";
  if (n.indexOf("purchas") >= 0 || n.indexOf("nte_po") >= 0 || n.indexOf("ntepoh") >= 0 || n === "po") return "purchasing";
  if (n.indexOf("quote") >= 0) return "quotes";
  if (n === "gl" || n.indexOf("nteglb") >= 0 || n.indexOf("nte_gl") >= 0) return "gl";
  for (let i = 0; i < FRESHNESS_DOMAINS.length; i++) {
    const id = FRESHNESS_DOMAINS[i].id.replace(/-/g, "");
    if (n === id || n.indexOf(id) >= 0) return FRESHNESS_DOMAINS[i].id;
  }
  return null;
}

function humanizeToken(raw: string) {
  const cleaned = String(raw || "")
    .replace(/^nte_/i, "")
    .replace(/[_-]+/g, " ")
    .trim();
  if (!cleaned) return "Inform NTE sync";
  return cleaned.replace(/\b[a-z]/g, function (ch) {
    return ch.toUpperCase();
  });
}

function jobNote(row: ImportJobRow) {
  if (row.lifecycle === "running" && row.staleReason === "running-too-long") {
    return "This Inform NTE job has been running longer than " + IMPORT_JOB_RUNNING_STALE_MINUTES + " minutes.";
  }
  if (row.staleReason === "last-success-old") {
    return "Last successful extract is older than " + IMPORT_HEALTH_STALE_HOURS + " hours (typical overnight sync).";
  }
  if (row.lifecycle === "failed") {
    return row.error || "The latest Inform NTE job for this pipeline failed.";
  }
  if (row.lifecycle === "queued") return "This Inform NTE job is queued and has not started.";
  if (row.lifecycle === "running") return "This Inform NTE job is running now.";
  if (row.lifecycle === "success") return "Latest Inform NTE job finished successfully.";
  return "No job-status columns were found — health is inferred from extract load timestamps.";
}

function stampFromIso(iso: string | null, source: string, now: Date): FreshnessStamp | null {
  return makeStamp({
    value: iso,
    kind: "watermark",
    source: source,
    now: now,
  });
}

function domainLifecycle(row: FreshnessDomainRow): ImportJobLifecycle {
  if (row.missing && !row.stamp) return "unknown";
  if (row.stamp && (row.stamp.kind === "load" || row.stamp.kind === "watermark")) return "success";
  return "unknown";
}

function domainLastSuccess(row: FreshnessDomainRow) {
  if (!row.stamp) return null;
  if (row.stamp.kind === "as-of") return null;
  return row.stamp;
}

export function domainToHealthRow(
  row: FreshnessDomainRow,
  now: Date,
  overlay?: { lastFailure?: FreshnessStamp | null; lifecycle?: ImportJobLifecycle; error?: string | null }
): ImportHealthDomainRow {
  const lastSuccess = domainLastSuccess(row);
  const lifecycle = overlay && overlay.lifecycle ? overlay.lifecycle : domainLifecycle(row);
  const classified = classifyJobHealth({
    lifecycle: lifecycle,
    lastSuccessIso: lastSuccess && lastSuccess.iso,
    now: now,
  });
  let status = classified.health;
  if (row.missing && !row.stamp) {
    // nte_customer (and other optional extracts) may be absent on BI — do not fail the pipeline.
    status = "fresh";
  } else if (row.stamp && row.stamp.kind === "as-of") {
    status = "fresh";
  }
  return {
    id: row.id,
    label: row.label,
    status: status,
    lifecycle: lifecycle,
    stamp: lastSuccess || row.stamp,
    lastSuccess: lastSuccess || row.stamp,
    lastFailure: overlay && overlay.lastFailure ? overlay.lastFailure : null,
    asOf: row.asOf,
    stale: classified.stale,
    missing: row.missing,
    note: overlay && overlay.error ? overlay.error : row.note,
    tables: [],
    rowTotal: null,
    rowDelta: null,
  };
}

function countLifecycle(jobs: ImportJobRow[], lifecycle: ImportJobLifecycle) {
  let n = 0;
  for (let i = 0; i < jobs.length; i++) {
    if (jobs[i].lifecycle === lifecycle) n += 1;
  }
  return n;
}

function overallLifecycle(jobs: ImportJobRow[], lastSuccess: FreshnessStamp | null, lastFailure: FreshnessStamp | null) {
  if (countLifecycle(jobs, "running") > 0) return "running";
  if (countLifecycle(jobs, "queued") > 0 && countLifecycle(jobs, "failed") === 0) return "queued";
  if (lastFailure && (!lastSuccess || (lastFailure.iso && lastSuccess.iso && lastFailure.iso > lastSuccess.iso))) {
    return "failed";
  }
  if (countLifecycle(jobs, "failed") > 0 && !lastSuccess) return "failed";
  if (lastSuccess) return "success";
  if (countLifecycle(jobs, "queued") > 0) return "queued";
  return "unknown";
}

function summarizeImportHealth(opts: { sourceMode: ImportHealthSourceMode; overall: ImportHealthOverall; jobCount: number }) {
  if (opts.sourceMode === "empty") {
    return "No Inform NTE load watermark, job log, or domain timestamps were found on Neon.";
  }
  const bits = [
    "Pipeline " + opts.overall.health,
    opts.overall.lifecycle !== "unknown" ? "current " + opts.overall.lifecycle : "",
    opts.jobCount ? opts.jobCount + " job" + (opts.jobCount === 1 ? "" : "s") : "",
  ].filter(Boolean);
  if (opts.sourceMode === "job-log") return bits.join(" · ") + " from Inform NTE job logs.";
  if (opts.sourceMode === "watermark") return bits.join(" · ") + " from the sync watermark.";
  if (opts.sourceMode === "load-column") return bits.join(" · ") + " from extract load columns.";
  return bits.join(" · ") + " from as-of business dates (not a load watermark).";
}

function tenantPred(alias: string, tenantCol: string | null, companyTag: string, paramIndex: number) {
  if (!tenantCol || !companyTag) return { sql: "", params: [] as string[] };
  return {
    sql: " WHERE TRIM(" + alias + "." + quoteIdent(tenantCol) + "::text) = $" + paramIndex,
    params: [companyTag],
  };
}

function selectExpr(alias: string, column: string | null, asName: string) {
  if (!column) return "NULL::text AS " + quoteIdent(asName);
  return alias + "." + quoteIdent(column) + "::text AS " + quoteIdent(asName);
}

type JobLogPlan = {
  table: string;
  tenantCol: string | null;
  statusCol: string | null;
  nameCol: string | null;
  startedCol: string | null;
  finishedCol: string | null;
  queuedCol: string | null;
  errorCol: string | null;
  failedAtCol: string | null;
  loadedCol: string | null;
};

function planJobLog(table: string, cols: SchemaColumn[]): JobLogPlan | null {
  const names = colNames(cols);
  const loadedCol = pickWatermarkStampColumn(names);
  const statusCol = pickNamedColumn(names, JOB_STATUS_CANDIDATES);
  const startedCol = pickNamedColumn(names, JOB_STARTED_CANDIDATES);
  const finishedCol = pickNamedColumn(names, JOB_FINISHED_CANDIDATES);
  const queuedCol = pickNamedColumn(names, JOB_QUEUED_CANDIDATES);
  const errorCol = pickNamedColumn(names, JOB_ERROR_CANDIDATES);
  const failedAtCol = pickNamedColumn(names, JOB_FAILED_AT_CANDIDATES);
  const nameCol = pickNamedColumn(names, JOB_NAME_CANDIDATES);
  if (!loadedCol && !statusCol && !startedCol && !finishedCol && !failedAtCol) return null;
  return {
    table: table,
    tenantCol: pickTenantColumn(names),
    statusCol: statusCol,
    nameCol: nameCol,
    startedCol: startedCol,
    finishedCol: finishedCol,
    queuedCol: queuedCol,
    errorCol: errorCol,
    failedAtCol: failedAtCol,
    loadedCol: loadedCol,
  };
}

function hasLifecycleColumns(plan: JobLogPlan) {
  return !!(plan.statusCol || plan.startedCol || plan.failedAtCol || plan.errorCol || plan.queuedCol);
}

function orderExpr(alias: string, plan: JobLogPlan) {
  const parts: string[] = [];
  const cols = [plan.finishedCol, plan.failedAtCol, plan.startedCol, plan.queuedCol, plan.loadedCol];
  for (let i = 0; i < cols.length; i++) {
    if (cols[i]) parts.push(alias + "." + quoteIdent(cols[i] as string));
  }
  if (!parts.length) return alias + "." + quoteIdent(plan.statusCol || "status");
  if (parts.length === 1) return parts[0];
  return "COALESCE(" + parts.join(", ") + ")";
}

type AggJob = {
  id: string;
  label: string;
  sourceTable: string;
  lifecycle: ImportJobLifecycle;
  lastSuccessIso: string | null;
  lastFailureIso: string | null;
  startedIso: string | null;
  queuedIso: string | null;
  error: string | null;
  eventAt: string | null;
};

function emptyAgg(id: string, label: string, sourceTable: string): AggJob {
  return {
    id: id,
    label: label,
    sourceTable: sourceTable,
    lifecycle: "unknown",
    lastSuccessIso: null,
    lastFailureIso: null,
    startedIso: null,
    queuedIso: null,
    error: null,
    eventAt: null,
  };
}

function applyParsedRow(agg: AggJob, parsed: {
  lifecycle: ImportJobLifecycle;
  startedAt: string | null;
  finishedAt: string | null;
  queuedAt: string | null;
  failedAt: string | null;
  loadedAt: string | null;
  error: string | null;
  eventAt: string | null;
}) {
  if (parsed.lifecycle === "success") {
    agg.lastSuccessIso = laterIso(agg.lastSuccessIso, parsed.finishedAt || parsed.loadedAt);
  }
  if (parsed.lifecycle === "failed") {
    agg.lastFailureIso = laterIso(agg.lastFailureIso, parsed.failedAt || parsed.finishedAt || parsed.loadedAt);
    if (parsed.error) agg.error = parsed.error;
  }
  if (parsed.lifecycle === "running") {
    agg.startedIso = laterIso(agg.startedIso, parsed.startedAt || parsed.loadedAt);
  }
  if (parsed.lifecycle === "queued") {
    agg.queuedIso = laterIso(agg.queuedIso, parsed.queuedAt);
  }
  if (!agg.eventAt || (parsed.eventAt && parsed.eventAt > agg.eventAt)) {
    agg.eventAt = parsed.eventAt;
    agg.lifecycle = parsed.lifecycle;
    if (parsed.lifecycle === "running") agg.startedIso = parsed.startedAt || parsed.loadedAt;
    if (parsed.lifecycle === "queued") agg.queuedIso = parsed.queuedAt;
    if (parsed.lifecycle === "failed" && parsed.error) agg.error = parsed.error;
  }
}

function finishJobRow(agg: AggJob, now: Date): ImportJobRow {
  const source = quoteRelation(agg.sourceTable);
  const classified = classifyJobHealth({
    lifecycle: agg.lifecycle,
    lastSuccessIso: agg.lastSuccessIso,
    runningStartedIso: agg.startedIso,
    now: now,
  });
  const row: ImportJobRow = {
    id: agg.id,
    label: agg.label,
    sourceTable: agg.sourceTable,
    lifecycle: agg.lifecycle,
    health: classified.health,
    lastSuccess: stampFromIso(agg.lastSuccessIso, "last success " + source, now),
    lastFailure: stampFromIso(agg.lastFailureIso, "last failure " + source, now),
    startedAt: stampFromIso(agg.startedIso, "started " + source, now),
    queuedAt: stampFromIso(agg.queuedIso, "queued " + source, now),
    runningForMinutes: agg.lifecycle === "running" ? minutesBetween(agg.startedIso, now) : null,
    stale: classified.stale,
    staleReason: classified.staleReason,
    error: agg.error,
    note: "",
  };
  row.note = jobNote(row);
  return row;
}

function jobIdFor(table: string, jobName: string | null) {
  if (!jobName) return "job-log:" + table;
  const domain = matchJobToDomain(jobName);
  if (domain) return domain;
  return "job-log:" + table + ":" + jobName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

async function loadJobLogs(opts: {
  companyTag: string;
  query?: FreshnessQueryFn;
  now: Date;
}): Promise<{ jobs: ImportJobRow[]; errors: ImportHealthError[]; usedJobLog: boolean }> {
  const errors: ImportHealthError[] = [];
  const [tableRows, columnRows] = await Promise.all([
    execQuery(
      opts.query,
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
    ),
    execQuery(
      opts.query,
      "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'"
    ),
  ]);

  const tableNames: string[] = [];
  for (let i = 0; i < tableRows.length; i++) {
    const name = String(tableRows[i].table_name || "").trim();
    if (name) tableNames.push(name);
  }
  const columns: SchemaColumn[] = [];
  for (let i = 0; i < columnRows.length; i++) {
    const table = String(columnRows[i].table_name || "").trim();
    const name = String(columnRows[i].column_name || "").trim();
    if (!table || !name) continue;
    columns.push({
      table: table,
      name: name,
      dataType: String(columnRows[i].data_type || ""),
    });
  }
  const byTable = tablesByName(columns);
  const watermarkTables = listWatermarkTables(tableNames);
  const aggs: Record<string, AggJob> = {};
  let usedJobLog = false;

  for (let t = 0; t < watermarkTables.length; t++) {
    const table = watermarkTables[t];
    if (!isWatermarkTableName(table)) continue;
    const plan = planJobLog(table, byTable[table] || []);
    if (!plan || !hasLifecycleColumns(plan)) continue;
    const filt = tenantPred("t", plan.tenantCol, opts.companyTag, 1);
    const sql =
      "SELECT " +
      [
        selectExpr("t", plan.statusCol, "status"),
        selectExpr("t", plan.nameCol, "job_name"),
        selectExpr("t", plan.startedCol, "started_at"),
        selectExpr("t", plan.finishedCol, "finished_at"),
        selectExpr("t", plan.queuedCol, "queued_at"),
        selectExpr("t", plan.errorCol, "error"),
        selectExpr("t", plan.failedAtCol, "failed_at"),
        selectExpr("t", plan.loadedCol, "loaded_at"),
      ].join(", ") +
      " FROM " +
      quoteRelation(table) +
      " t" +
      filt.sql +
      " ORDER BY " +
      orderExpr("t", plan) +
      " DESC NULLS LAST LIMIT 80";
    let rows: Record<string, unknown>[] = [];
    try {
      rows = await execQuery(opts.query, sql, filt.params);
    } catch (e: unknown) {
      const message = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "job log query failed";
      errors.push({ source: table, summary: message, status: "error", detail: message, message: message });
      continue;
    }
    if (!rows.length) continue;
    usedJobLog = true;
    for (let r = 0; r < rows.length; r++) {
      const raw = rows[r];
      const startedAt = textCell(raw, "started_at");
      const finishedAt = textCell(raw, "finished_at");
      const queuedAt = textCell(raw, "queued_at");
      const failedAt = textCell(raw, "failed_at");
      const loadedAt = textCell(raw, "loaded_at");
      const error = textCell(raw, "error");
      const jobName = textCell(raw, "job_name");
      const lifecycle = inferLifecycleFromRow({
        status: classifyLifecycleStatus(textCell(raw, "status")),
        startedAt: startedAt,
        finishedAt: finishedAt,
        queuedAt: queuedAt,
        failedAt: failedAt,
        error: error,
        loadedAt: loadedAt,
      });
      const id = jobIdFor(table, jobName);
      const label = jobName ? humanizeToken(jobName) : humanizeToken(table);
      if (!aggs[id]) aggs[id] = emptyAgg(id, label, table);
      applyParsedRow(aggs[id], {
        lifecycle: lifecycle,
        startedAt: startedAt,
        finishedAt: finishedAt,
        queuedAt: queuedAt,
        failedAt: failedAt,
        loadedAt: loadedAt,
        error: error,
        eventAt: rowEventAt({
          lifecycle: lifecycle,
          startedAt: startedAt,
          finishedAt: finishedAt,
          queuedAt: queuedAt,
          failedAt: failedAt,
          loadedAt: loadedAt,
        }),
      });
    }
  }

  const jobs: ImportJobRow[] = [];
  const ids = Object.keys(aggs);
  for (let i = 0; i < ids.length; i++) jobs.push(finishJobRow(aggs[ids[i]], opts.now));
  jobs.sort(function (a, b) {
    const left = (a.lastSuccess && a.lastSuccess.iso) || (a.startedAt && a.startedAt.iso) || "";
    const right = (b.lastSuccess && b.lastSuccess.iso) || (b.startedAt && b.startedAt.iso) || "";
    return right < left ? -1 : right > left ? 1 : a.label.localeCompare(b.label);
  });
  return { jobs: jobs, errors: errors, usedJobLog: usedJobLog };
}

function jobsFromFreshness(freshness: FreshnessReport, now: Date): ImportJobRow[] {
  const jobs: ImportJobRow[] = [];
  if (freshness.overall && (freshness.overall.kind === "watermark" || freshness.overall.kind === "load")) {
    const classified = classifyJobHealth({
      lifecycle: "success",
      lastSuccessIso: freshness.overall.iso,
      now: now,
    });
    const row: ImportJobRow = {
      id: "inform-nte",
      label: "Inform NTE extract",
      sourceTable: null,
      lifecycle: "success",
      health: classified.health,
      lastSuccess: freshness.overall,
      lastFailure: null,
      startedAt: null,
      queuedAt: null,
      runningForMinutes: null,
      stale: classified.stale,
      staleReason: classified.staleReason,
      error: null,
      note: "",
    };
    row.note = jobNote(row);
    jobs.push(row);
  }
  return jobs;
}

export function emptyReconReport() {
  return {
    checks: [] as Array<{
      id: string;
      label: string;
      domainId: string;
      status: "ok" | "watch" | "gap" | "missing" | "skipped";
      expected: string;
      landed: string;
      gapCount: number | null;
      gapLabel: string;
      note: string;
      samples: Array<{ key: string; customer?: string; salesman?: string }>;
    }>,
    partialDomainIds: [] as string[],
    summary: "Reconciliation checks are not computed on this job-health path. pipeline.jobs has last success, last failure, running, and queued.",
  };
}

export function importHealthForFreshnessApi(report: ImportHealthReport) {
  return {
    health: report.overall.health,
    overallStatus: report.overall.health,
    errors: report.errors,
    healthDomains: report.domains,
    pipeline: report,
    snapshotAt: report.checkedAt,
    snapshotNote:
      "Row-count deltas are not stored on this job-health path. Use pipeline.jobs for last success, last failure, running, and queued.",
    recon: emptyReconReport(),
  };
}

export async function loadImportHealth(opts: {
  companyTag: string;
  query?: FreshnessQueryFn;
  now?: Date;
  freshness?: FreshnessReport;
}): Promise<ImportHealthReport> {
  const companyTag = String(opts.companyTag || "").trim();
  const now = opts.now || new Date();
  const freshness =
    opts.freshness ||
    (await loadDataFreshness({
      companyTag: companyTag,
      query: opts.query,
      now: now,
    }));
  const log = await loadJobLogs({
    companyTag: companyTag,
    query: opts.query,
    now: now,
  });

  const overlayByDomain: Record<string, { lastFailure?: FreshnessStamp | null; lifecycle?: ImportJobLifecycle; error?: string | null }> =
    {};
  for (let i = 0; i < log.jobs.length; i++) {
    const job = log.jobs[i];
    const domainId = matchJobToDomain(job.id) || matchJobToDomain(job.label) || matchJobToDomain(job.sourceTable || "");
    if (!domainId) continue;
    overlayByDomain[domainId] = {
      lastFailure: job.lastFailure,
      lifecycle: job.lifecycle,
      error: job.error,
    };
  }

  const domains: ImportHealthDomainRow[] = [];
  for (let i = 0; i < freshness.domains.length; i++) {
    domains.push(domainToHealthRow(freshness.domains[i], now, overlayByDomain[freshness.domains[i].id]));
  }

  const jobs = log.usedJobLog && log.jobs.length ? log.jobs : jobsFromFreshness(freshness, now);
  const healthSubjects = jobs.length ? jobs : domains;
  const health = overallHealthFromJobs(healthSubjects);
  let lastSuccess: FreshnessStamp | null = freshness.overall && freshness.overall.kind !== "as-of" ? freshness.overall : null;
  let lastFailure: FreshnessStamp | null = null;
  for (let i = 0; i < jobs.length; i++) {
    lastSuccess = laterStamp(lastSuccess, jobs[i].lastSuccess);
    lastFailure = laterStamp(lastFailure, jobs[i].lastFailure);
  }
  const lifecycle = overallLifecycle(jobs, lastSuccess, lastFailure);
  let staleCount = 0;
  for (let i = 0; i < jobs.length; i++) {
    if (jobs[i].stale) staleCount += 1;
  }
  if (!jobs.length) {
    for (let i = 0; i < domains.length; i++) {
      if (domains[i].stale) staleCount += 1;
    }
  }
  const overall: ImportHealthOverall = {
    health: health,
    lifecycle: lifecycle,
    lastSuccess: lastSuccess,
    lastFailure: lastFailure,
    runningCount: countLifecycle(jobs, "running"),
    queuedCount: countLifecycle(jobs, "queued"),
    failedCount: countLifecycle(jobs, "failed"),
    staleCount: staleCount,
    stale: health === "stale" || health === "partial" || freshness.stale,
  };
  let sourceMode: ImportHealthSourceMode = freshness.sourceMode;
  if (log.usedJobLog) sourceMode = "job-log";

  return {
    timezone: FRESHNESS_TZ,
    checkedAt: now.toISOString(),
    staleHours: IMPORT_HEALTH_STALE_HOURS,
    runningStaleMinutes: IMPORT_JOB_RUNNING_STALE_MINUTES,
    overall: overall,
    jobs: jobs,
    domains: domains,
    errors: log.errors,
    sourceMode: sourceMode,
    sourceSummary: summarizeImportHealth({
      sourceMode: sourceMode,
      overall: overall,
      jobCount: jobs.length,
    }),
  };
}
