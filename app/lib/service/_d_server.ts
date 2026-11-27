/**
 * STREAM D server-only contract shims — swap for app/lib/service/{auth,db}.ts
 * (and requireServicePage.ts) when Coder 1's PR 1 lands. Signatures match
 * CONTRACTS.md. Do not import this file from client components.
 */

import { NextResponse } from "next/server";
import { getSql as getNeonSql } from "../db";
import { sessionAllowsMaster } from "../auth/productAccess";
import { getAuthSession, requireMasterSession } from "../auth/sessionTenant";
import {
  requireApiTenantScope,
  requireExplicitTenantForWrite,
  requireSingleTenantScope,
} from "../tenant-scope";
import { logMaskedSetupError } from "../auth/setupHttpCopy";
import { internalErrorResponse } from "../http/internalError";
import {
  SERVICE_GENERIC_SETUP,
  ServiceClientError,
  isServiceClientError,
  type SequenceKind,
  type ServiceRole,
} from "./_d_contract_shims";

export { ServiceClientError, isServiceClientError, serviceClientError } from "./_d_contract_shims";

export type ServiceSql = (query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

let sqlOverride: ServiceSql | null = null;

export function setServiceSqlForTests(sql: ServiceSql | null): void {
  sqlOverride = sql;
}

function wrapNeon(): ServiceSql {
  const neonSql = getNeonSql();
  return async function sql(query: string, params?: unknown[]) {
    const rows = await neonSql(query, params || []);
    return (Array.isArray(rows) ? rows : []) as Record<string, unknown>[];
  };
}

/** A's `getSql()` — parameterized `(query, params?)` on DATABASE_URL. */
export function getSql(): ServiceSql {
  if (sqlOverride) return sqlOverride;
  return wrapNeon();
}

export const getServiceSql = getSql;

export function serviceTenantSql(alias: string, param = "$1"): string {
  const col = alias ? alias + ".tenant_id" : "tenant_id";
  return col + " = " + param + "::uuid";
}

export const SERVICE_TABLES = [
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

const PROBE_CORE = ["service_jobs", "service_estimates", "service_invoices"] as const;

export class ServiceSetupError extends Error {
  readonly name = "ServiceSetupError";
  constructor(message = SERVICE_GENERIC_SETUP) {
    super(message);
  }
}

export function isServiceSetupError(value: unknown): value is ServiceSetupError {
  if (value instanceof ServiceSetupError) return true;
  return !!(value && typeof value === "object" && (value as { name?: unknown }).name === "ServiceSetupError");
}

export async function probeServiceSchema(
  sql?: ServiceSql,
  opts?: { fresh?: boolean }
): Promise<{ ready: boolean; missing: string[] }> {
  const client = sql || getSql();
  const tables: readonly string[] = opts && opts.fresh ? SERVICE_TABLES : PROBE_CORE;
  const missing: string[] = [];
  for (let i = 0; i < tables.length; i++) {
    try {
      await client("SELECT 1 FROM public." + tables[i] + " LIMIT 0");
    } catch {
      missing.push(tables[i]);
    }
  }
  return { ready: missing.length === 0, missing: missing };
}

export async function requireServiceSchema(sql?: ServiceSql): Promise<void> {
  const probe = await probeServiceSchema(sql);
  if (!probe.ready) throw new ServiceSetupError();
}

function pgCode(err: unknown): string {
  if (!err || typeof err !== "object") return "";
  const rec = err as { code?: unknown };
  return rec.code == null ? "" : String(rec.code);
}

export function serviceHttpResponse(err: unknown, logLabel: string): NextResponse {
  if (isServiceClientError(err)) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const code = pgCode(err);
  if (isServiceSetupError(err) || code === "42P01" || code === "42501" || code === "42703") {
    logMaskedSetupError(logLabel, err);
    return NextResponse.json({ error: SERVICE_GENERIC_SETUP, code: "service_setup_needed" }, { status: 503 });
  }
  return internalErrorResponse(err, logLabel);
}

export type ServiceSessionOk = {
  ok: true;
  userId: string;
  username: string;
  isMaster: boolean;
};

export type ServiceTenantOk = {
  ok: true;
  tenantId: string;
  username: string;
  techId: string | null;
  serviceRole: ServiceRole;
  userId: string;
  isMaster: boolean;
  tenantName: string;
};

export type ServiceTenantErr = { ok: false; response: NextResponse };

let requireServiceTenantOverride: ((request: Request) => Promise<ServiceTenantOk | ServiceTenantErr>) | null = null;

export function setRequireServiceTenantForTests(
  fn: ((request: Request) => Promise<ServiceTenantOk | ServiceTenantErr>) | null
): void {
  requireServiceTenantOverride = fn;
}

export async function requireServiceSession(): Promise<ServiceSessionOk | ServiceTenantErr> {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated;
  const session = await getAuthSession();
  const user = session && session.user;
  return {
    ok: true,
    userId: gated.userId,
    username: gated.username,
    isMaster: !!(user && sessionAllowsMaster(user)),
  };
}

export function serviceRoleCanManage(role: ServiceRole | string | null | undefined): boolean {
  return role === "manager" || role === "office" || role === "dispatcher" || role === "advisor";
}

export async function lookupServiceTech(
  sql: ServiceSql,
  tenantId: string,
  userId: string
): Promise<{ techId: string | null; serviceRole: ServiceRole }> {
  try {
    const rows = await sql(
      "SELECT id, service_role FROM public.service_technicians WHERE " +
        serviceTenantSql("", "$1") +
        " AND user_id = $2::uuid AND deleted_at IS NULL LIMIT 1",
      [tenantId, userId]
    );
    if (!rows[0]) return { techId: null, serviceRole: "office" };
    const role = String(rows[0].service_role || "");
    const serviceRole: ServiceRole =
      role === "technician" || role === "advisor" || role === "dispatcher" || role === "office" || role === "manager"
        ? role
        : "office";
    return { techId: String(rows[0].id), serviceRole: serviceRole };
  } catch {
    return { techId: null, serviceRole: "office" };
  }
}

/**
 * loginMasterOnly product — not in PRODUCT_ACCESS_IDS. Master session plus a
 * single tenant. Combined / All → 400 Pick one tenant.
 */
export async function requireServiceTenant(request: Request): Promise<ServiceTenantOk | ServiceTenantErr> {
  if (requireServiceTenantOverride) return requireServiceTenantOverride(request);
  const gated = await requireServiceSession();
  if (!gated.ok) return gated;
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped;
  const picked = requireExplicitTenantForWrite(scoped.tenant, request);
  if (!picked.ok) return picked;
  const single = requireSingleTenantScope(scoped.scope);
  if (!single.ok) return single;
  const tenantId = scoped.scope.primary && scoped.scope.primary.id;
  const tenantName = (scoped.scope.primary && scoped.scope.primary.name) || (scoped.tenant && scoped.tenant.tenantName) || "";
  if (!tenantId) {
    return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
  }
  const tech = await lookupServiceTech(getSql(), tenantId, gated.userId);
  return {
    ok: true,
    tenantId: tenantId,
    username: gated.username,
    techId: tech.techId,
    serviceRole: tech.serviceRole,
    userId: gated.userId,
    isMaster: gated.isMaster,
    tenantName: tenantName,
  };
}

export function requestClientIp(request: Request | null | undefined): string | null {
  if (!request) return null;
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0] ? forwarded.split(",")[0].trim() : "";
  return first || request.headers.get("x-real-ip") || request.headers.get("cf-connecting-ip") || null;
}

const SEQUENCE_START: Record<SequenceKind, number> = {
  job: 1001,
  estimate: 3001,
  invoice: 5001,
  customer: 1,
};

export async function nextNumber(sql: ServiceSql, tenantId: string, kind: SequenceKind): Promise<number> {
  const updated = await sql(
    "UPDATE public.service_sequences SET next_value = next_value + 1 WHERE " +
      serviceTenantSql("", "$1") +
      " AND kind = $2 RETURNING next_value - 1 AS n",
    [tenantId, kind]
  );
  if (updated[0] && updated[0].n != null) return Number(updated[0].n);
  const start = SEQUENCE_START[kind] || 1;
  const inserted = await sql(
    "INSERT INTO public.service_sequences (tenant_id, kind, next_value) VALUES ($1::uuid, $2, $3) ON CONFLICT (tenant_id, kind) DO UPDATE SET next_value = public.service_sequences.next_value + 1 RETURNING next_value - 1 AS n",
    [tenantId, kind, start + 1]
  );
  return Number(inserted[0] && inserted[0].n != null ? inserted[0].n : start);
}

export function newServiceId(): string {
  const cryptoObj = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") return cryptoObj.randomUUID();
  return "00000000-0000-4000-8000-000000000000";
}

export function num(value: unknown, fallback = 0): number {
  if (value == null || value === "") return fallback;
  const n = Number(value);
  return isFinite(n) ? n : fallback;
}

export function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return isFinite(n) ? n : null;
}

export function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

export function strOrNull(value: unknown): string | null {
  if (value == null) return null;
  const out = String(value).trim();
  return out || null;
}

export function bool(value: unknown, fallback = false): boolean {
  if (value == null) return fallback;
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  const raw = String(value).trim().toLowerCase();
  if (raw === "t" || raw === "true" || raw === "1" || raw === "yes") return true;
  if (raw === "f" || raw === "false" || raw === "0" || raw === "no") return false;
  return fallback;
}

export function iso(value: unknown): string | null {
  return isoOrNull(value);
}

export function isoOrNull(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value));
  if (!isNaN(d.getTime())) return d.toISOString();
  return null;
}

export function ymd(value: unknown): string | null {
  return dateOrNull(value);
}

export function dateOrNull(value: unknown): string | null {
  if (value == null || value === "") return null;
  const raw = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const d = value instanceof Date ? value : new Date(raw);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function jsonParse<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "object") return value as T;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return fallback;
  }
}
