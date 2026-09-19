/**
 * Import / sync job health helpers for GET /api/settings/freshness.
 *
 * There is no first-class import_job table. We:
 *   1. Classify watermark / sync_log / etl_run rows when information_schema finds them
 *   2. Infer last success from Inform load stamps when no job log exists
 *   3. Mark stale when last success is older than 24h, or a run exceeds 3h
 *
 * Fresh = a real last-success / load / max timestamp younger than 24h vs now (America/New_York).
 * Date-only YYYY-MM-DD book-through is a books-through label, not a Fresh clock.
 * Reads only. Never ALTER nte_*.
 */

import { FRESHNESS_DOMAINS, FRESHNESS_STALE_HOURS, isStaleLoad } from "./dataFreshness";

export type ImportHealthJobState = "success" | "failed" | "running" | "queued" | "unknown";

export type ImportHealthLastFail = {
  iso: string | null;
  source: string;
  summary: string;
};

/** Last-success older than this is stale (Fresh = younger than 24h). */
export const LAST_SUCCESS_STALE_HOURS = FRESHNESS_STALE_HOURS;
/** A job still marked running/in_progress longer than this is treated as stale. */
export const RUNNING_STALE_HOURS = 3;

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
export const JOB_QUEUED_CANDIDATES = ["queued_at", "enqueued_at", "submitted_at"];
export const JOB_ERROR_CANDIDATES = [
  "error",
  "error_message",
  "last_error",
  "err",
  "message",
  "detail",
  "notes",
  "fail_reason",
];
export const JOB_FAILED_AT_CANDIDATES = ["failed_at", "error_at"];

const SUCCESS_STATUS = ["success", "succeeded", "ok", "completed", "complete", "done", "finished", "pass", "passed"];
const FAILED_STATUS = ["fail", "failed", "error", "errored", "failure", "fatal", "aborted", "abort", "timeout"];
const RUNNING_STATUS = ["running", "in_progress", "started", "active", "processing", "executing", "loading", "syncing"];
const QUEUED_STATUS = ["queued", "pending", "waiting", "scheduled", "new", "enqueued"];

export type DomainJobOverlay = {
  watermarkFailed: boolean;
  runningTooLong: boolean;
  watermarkRunning: boolean;
  watermarkQueued: boolean;
};

export type ImportJobHealth = {
  jobState: ImportHealthJobState;
  runningTooLong: boolean;
  lastFail: ImportHealthLastFail | null;
  domainOverlays: Record<string, DomainJobOverlay>;
};

export function normalizeStatusToken(raw: unknown) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function classifyLifecycleStatus(raw: unknown): ImportHealthJobState | null {
  const token = normalizeStatusToken(raw);
  if (!token) return null;
  if (SUCCESS_STATUS.indexOf(token) >= 0) return "success";
  if (FAILED_STATUS.indexOf(token) >= 0) return "failed";
  if (RUNNING_STATUS.indexOf(token) >= 0) return "running";
  if (QUEUED_STATUS.indexOf(token) >= 0) return "queued";
  return null;
}

export function inferLifecycleFromRow(opts: {
  status: ImportHealthJobState | null;
  startedAt: string | null;
  finishedAt: string | null;
  queuedAt: string | null;
  failedAt: string | null;
  error: string | null;
  loadedAt: string | null;
}): ImportHealthJobState {
  if (opts.status && opts.status !== "unknown") return opts.status;
  if (opts.startedAt && (!opts.finishedAt || opts.startedAt > opts.finishedAt)) return "running";
  if (opts.failedAt && (!opts.finishedAt || opts.failedAt >= opts.finishedAt)) return "failed";
  if (opts.error && !opts.finishedAt && !opts.loadedAt) return "failed";
  if (opts.finishedAt || opts.loadedAt) return "success";
  if (opts.queuedAt) return "queued";
  if (opts.error) return "failed";
  return "unknown";
}

export function isJobRunningStale(startedIso: string | null, now = new Date(), hours = RUNNING_STALE_HOURS) {
  return isStaleLoad(startedIso, now, hours);
}

export function isLastSuccessStale(iso: string | null, now = new Date(), hours = LAST_SUCCESS_STALE_HOURS) {
  return isStaleLoad(iso, now, hours);
}

export function inferJobStateFromExtract(opts: {
  jobState: ImportHealthJobState;
  overallKind: "watermark" | "load" | "as-of" | null;
  overallIso: string | null;
}): ImportHealthJobState {
  if (opts.jobState !== "unknown") return opts.jobState;
  if (opts.overallIso && (opts.overallKind === "load" || opts.overallKind === "watermark")) {
    return "success";
  }
  return "unknown";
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
  if (n.indexOf("customer") >= 0) return "crm-inform";
  if (n.indexOf("openorder") >= 0 || n.indexOf("ntesoh") >= 0 || n === "so") return "open-orders";
  if (n.indexOf("purchas") >= 0 || n.indexOf("ntepoh") >= 0 || n === "po") return "purchasing";
  if (n.indexOf("quote") >= 0) return "quotes";
  if (n === "gl" || n.indexOf("nteglb") >= 0 || n.indexOf("ntegl") >= 0) return "gl";
  for (let i = 0; i < FRESHNESS_DOMAINS.length; i++) {
    const id = FRESHNESS_DOMAINS[i].id.replace(/-/g, "");
    if (n === id || n.indexOf(id) >= 0) return FRESHNESS_DOMAINS[i].id;
  }
  return null;
}

export function emptyDomainOverlay(): DomainJobOverlay {
  return {
    watermarkFailed: false,
    runningTooLong: false,
    watermarkRunning: false,
    watermarkQueued: false,
  };
}

export function applyJobOverlay(overlays: Record<string, DomainJobOverlay>, domainId: string | null, state: ImportHealthJobState, runningTooLong: boolean) {
  if (!domainId) return;
  const row = overlays[domainId] || emptyDomainOverlay();
  if (state === "failed") row.watermarkFailed = true;
  if (runningTooLong) row.runningTooLong = true;
  if (state === "running" && !runningTooLong) row.watermarkRunning = true;
  if (state === "queued") row.watermarkQueued = true;
  overlays[domainId] = row;
}

export function jobOverlayFor(overlays: Record<string, DomainJobOverlay>, domainId: string): DomainJobOverlay {
  return overlays[domainId] || emptyDomainOverlay();
}

export function rankJobState(state: ImportHealthJobState): number {
  if (state === "failed") return 4;
  if (state === "running") return 3;
  if (state === "queued") return 2;
  if (state === "success") return 1;
  return 0;
}

export function preferJobState(current: ImportHealthJobState, next: ImportHealthJobState): ImportHealthJobState {
  if (rankJobState(next) > rankJobState(current)) return next;
  return current;
}

export function staleNote(status: string, runningTooLong: boolean) {
  if (status === "stale" && runningTooLong) {
    return "Extract job has been running longer than " + RUNNING_STALE_HOURS + " hours.";
  }
  if (status === "stale") {
    return "Extract load timestamp is older than " + LAST_SUCCESS_STALE_HOURS + " hours.";
  }
  return "";
}
