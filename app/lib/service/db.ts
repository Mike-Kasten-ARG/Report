/**
 * AskMike Service DB helpers (A owns this file; B/C/D import, do not edit without A's review).
 *
 * - Ask Mike BI DATABASE_URL only, through getSql() in app/lib/db.ts. Never CRM_DATABASE_URL
 *   (that connection is the Hermes Neon). Never read or write nte_*.
 * - The app never CREATEs or ALTERs. Tables come from owner-setup.sql, applied by hand with
 *   Mike's OK. Until then every route answers 503 { code: "service_setup_needed" } and pages
 *   show <ServiceSetupNeeded/>.
 * - Every query is tenant-scoped: `WHERE <alias>.tenant_id = $1::uuid` (serviceTenantSql) with
 *   the tenantId from requireServiceTenant(). Never trust a tenant id from the request body.
 */

import { NextResponse } from "next/server";
import { getSql as getBiSql } from "../db";
import { uuidTenantSql } from "../auth/sessionTenant";
import { TenantAuthError } from "../auth/tenantAuthError";
import { internalErrorResponse } from "../http/internalError";
import type { ServiceSequenceKind, ServiceSetupStatus } from "./types";

/** Every table in owner-setup.sql, in creation order. Kept in sync by owner-setup.test.ts. */
export const SERVICE_TABLES = [
  "service_tenant_access",
  "service_settings",
  "service_sequences",
  "service_technicians",
  "service_customers",
  "service_contacts",
  "service_locations",
  "service_parts",
  "service_services",
  "service_equipment_models",
  "service_model_bom",
  "service_installed_equipment",
  "service_jobs",
  "service_job_events",
  "service_job_attachments",
  "service_estimates",
  "service_estimate_options",
  "service_estimate_lines",
  "service_estimate_line_parts",
  "service_invoices",
  "service_invoice_lines",
  "service_payments",
  "service_membership_plans",
  "service_memberships",
  "service_import_batches",
  "service_notifications",
] as const;
export type ServiceTable = (typeof SERVICE_TABLES)[number];

export const SERVICE_SETUP_CODE = "service_setup_needed" as const;
/** Curated copy only. Never put driver/SQL text in a response. */
export const SERVICE_SETUP_COPY =
  "AskMike Service is not set up for this database yet. Ask the database owner to apply app/lib/service/owner-setup.sql.";

/** First human-readable number per tenant: Job #1001, EST-3001, INV-5001, customer 1. */
export const SERVICE_SEQUENCE_START: Record<ServiceSequenceKind, number> = {
  job: 1001,
  estimate: 3001,
  invoice: 5001,
  customer: 1,
};

/** Minimal query surface: neon() in prod, a fake or PGlite adapter in tests. */
export type ServiceSql = (query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

/** Test-only: point getServiceSql() at a fake or PGlite adapter. Pass null to restore. */
let sqlOverrideForTests: ServiceSql | null = null;
export function setServiceSqlForTests(sql: ServiceSql | null) {
  sqlOverrideForTests = sql;
}

export function getServiceSql(): ServiceSql {
  if (sqlOverrideForTests) return sqlOverrideForTests;
  const sql = getBiSql() as unknown as {
    (q: string, p?: unknown[]): Promise<unknown>;
    query?: (q: string, p?: unknown[]) => Promise<unknown>;
  };
  return async function (query: string, params?: unknown[]) {
    const res = typeof sql.query === "function" ? await sql.query(query, params || []) : await sql(query, params || []);
    if (Array.isArray(res)) return res as Record<string, unknown>[];
    const rows = res && typeof res === "object" ? (res as { rows?: unknown }).rows : null;
    return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  };
}

/** `alias.tenant_id = $n::uuid`. Same helper as Collections (uuidTenantSql). */
export function serviceTenantSql(alias: string, paramSql: string): string {
  return uuidTenantSql(alias, paramSql);
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------
export class ServiceSetupError extends Error {
  readonly code = SERVICE_SETUP_CODE;
  readonly missing: string[];
  constructor(missing: string[] = []) {
    super(SERVICE_SETUP_COPY);
    this.name = "ServiceSetupError";
    this.missing = missing;
  }
}

/** Typed 4xx with curated, user-safe text (validation, not found, conflict). */
export class ServiceClientError extends Error {
  readonly status: number;
  /** Curated, user-safe text. Only this is ever sent to the client. */
  readonly publicMessage: string;
  constructor(status: number, publicMessage: string) {
    super(publicMessage);
    this.name = "ServiceClientError";
    this.status = status;
    this.publicMessage = publicMessage;
  }
}

export function serviceClientError(status: 400 | 403 | 404 | 409 | 422, message: string): ServiceClientError {
  return new ServiceClientError(status, message);
}

export function serviceSqlState(e: unknown): string {
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur && typeof cur === "object"; depth++) {
    const row = cur as { code?: unknown; sqlstate?: unknown; cause?: unknown };
    const raw = String(row.code || row.sqlstate || "").trim().toUpperCase();
    if (/^[0-9A-Z]{5}$/.test(raw)) return raw;
    cur = row.cause;
  }
  return "";
}

/** 42P01 undefined_table, 42501 insufficient_privilege, 42703 undefined_column → owner setup. */
export function isServiceSetupSqlError(e: unknown): boolean {
  const code = serviceSqlState(e);
  return code === "42P01" || code === "42501" || code === "42703";
}

/**
 * Route catch-all. ServiceClientError → its status + message. Missing tables / grants → 503
 * with curated setup copy. TenantAuthError / Pick one tenant → the shared handler. Else 500.
 */
export function serviceHttpResponse(err: unknown, logLabel: string): NextResponse {
  if (err instanceof ServiceClientError) {
    return NextResponse.json({ error: err.publicMessage }, { status: err.status });
  }
  if (err instanceof ServiceSetupError || isServiceSetupSqlError(err)) {
    console.warn("[" + logLabel + "] service setup needed (sqlstate " + (serviceSqlState(err) || "probe") + ")");
    return NextResponse.json({ error: SERVICE_SETUP_COPY, code: SERVICE_SETUP_CODE }, { status: 503 });
  }
  if (err instanceof TenantAuthError) {
    return internalErrorResponse(err, logLabel);
  }
  return internalErrorResponse(err, logLabel);
}

// ---------------------------------------------------------------------------
// Probe (no DDL, ever)
// ---------------------------------------------------------------------------
const PROBE_OK_TTL_MS = 60 * 1000;
let probeOkAt = 0;

export function resetServiceProbeCacheForTests() {
  probeOkAt = 0;
}

/** SELECT 1 FROM each service_* table LIMIT 0. Missing / unreadable tables are listed. */
export async function probeServiceSchema(sql: ServiceSql = getServiceSql(), opts?: { fresh?: boolean }): Promise<ServiceSetupStatus> {
  if (!(opts && opts.fresh) && probeOkAt && Date.now() - probeOkAt < PROBE_OK_TTL_MS) {
    return { ready: true, missing: [] };
  }
  const results = await Promise.all(
    SERVICE_TABLES.map(async function (table) {
      try {
        await sql("SELECT 1 FROM public." + table + " LIMIT 0");
        return null;
      } catch (e) {
        if (isServiceSetupSqlError(e)) return table;
        throw e;
      }
    })
  );
  const missing: string[] = [];
  for (let i = 0; i < results.length; i++) if (results[i]) missing.push(results[i] as string);
  const ready = missing.length === 0;
  if (ready) probeOkAt = Date.now();
  return { ready: ready, missing: missing };
}

/** Throw ServiceSetupError unless every service_* table is readable. Cached 60 s once ready. */
export async function requireServiceSchema(sql: ServiceSql = getServiceSql()): Promise<void> {
  const status = await probeServiceSchema(sql);
  if (!status.ready) throw new ServiceSetupError(status.missing);
}

// ---------------------------------------------------------------------------
// Numbering
// ---------------------------------------------------------------------------
/**
 * Next human-readable number for a tenant (atomic, one statement). First call inserts the row at
 * start + 1 and returns start; later calls bump and return the previous value.
 */
export async function nextNumber(sql: ServiceSql, tenantId: string, kind: ServiceSequenceKind): Promise<number> {
  const start = SERVICE_SEQUENCE_START[kind];
  if (!start) throw serviceClientError(400, "Unknown sequence");
  const rows = await sql(
    "INSERT INTO public.service_sequences (tenant_id, kind, next_value) VALUES ($1::uuid, $2::text, $3::bigint + 1) " +
      "ON CONFLICT (tenant_id, kind) DO UPDATE SET next_value = public.service_sequences.next_value + 1 " +
      "RETURNING next_value - 1 AS value",
    [tenantId, kind, start]
  );
  const value = rows && rows[0] ? Number(rows[0].value) : NaN;
  if (!Number.isFinite(value)) throw new Error("service sequence returned no value");
  return value;
}

// ---------------------------------------------------------------------------
// Entitlement read (not wired into sessions while the product is hidden)
// ---------------------------------------------------------------------------
/** service_tenant_access.enabled for a tenant. Missing table / row → false. */
export async function loadServiceTenantAccess(tenantId: string, sql: ServiceSql = getServiceSql()): Promise<boolean> {
  try {
    const rows = await sql(
      "SELECT enabled FROM public.service_tenant_access WHERE tenant_id = $1::uuid LIMIT 1",
      [tenantId]
    );
    return !!(rows[0] && (rows[0].enabled === true || rows[0].enabled === "t"));
  } catch (e) {
    if (isServiceSetupSqlError(e)) return false;
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Row value helpers (Neon returns numeric/bigint as strings)
// ---------------------------------------------------------------------------
export function num(value: unknown): number {
  if (value == null || value === "") return 0;
  const x = typeof value === "number" ? value : Number(value);
  return Number.isFinite(x) ? x : 0;
}

export function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const x = typeof value === "number" ? value : Number(value);
  return Number.isFinite(x) ? x : null;
}

export function strOrNull(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value);
  return s === "" ? null : s;
}

export function bool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

/** timestamptz → ISO string (null-safe). */
export function isoOrNull(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
}

/** date → "YYYY-MM-DD" (null-safe, no TZ shift for date-only strings). */
export function dateOrNull(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  const s = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
}

/** Alias requested by C: `getSql` from this module is the tenant-safe ServiceSql wrapper. */
export const getSql: () => ServiceSql = getServiceSql;
