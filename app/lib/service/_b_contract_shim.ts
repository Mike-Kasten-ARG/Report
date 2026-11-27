/**
 * TEMPORARY Stream B contract shim.
 *
 * Delete this file after merging Coder 1 (Stream A) PR 1. Switch B imports to:
 *   app/lib/service/{auth,db,routes,types}.ts
 *
 * Do not treat this as the source of truth once A's files exist.
 * Never edit A's files from this stream.
 */

import { NextResponse } from "next/server";
import { getSql as getAppSql } from "../db";
import {
  requireProductSession,
  type SessionTenant,
} from "../auth/sessionTenant";
import type { ProductAccessId } from "../auth/productAccess";
import {
  requireApiTenantScope,
  requireExplicitTenantForWrite,
  requireSingleTenantScope,
} from "../tenant-scope";
import { isClientError } from "../http/clientError";
import { internalErrorResponse } from "../http/internalError";
import { logMaskedSetupError, thrownSetupError, todoSetupMessage } from "../auth/setupHttpCopy";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";

/** A's routes.ts will own these names. Re-exported from the client-safe file. */
export {
  SERVICE_HREF,
  SERVICE_CUSTOMERS_HREF,
  SERVICE_PRICEBOOK_HREF,
  SERVICE_IMPORT_HREF,
  SERVICE_JOBS_HREF,
  SERVICE_ESTIMATES_HREF,
  SERVICE_INVOICES_HREF,
  SERVICE_CUSTOMERS_API,
  SERVICE_LOCATIONS_API,
  SERVICE_EQUIPMENT_API,
  SERVICE_PRICEBOOK_PARTS_API,
  SERVICE_PRICEBOOK_SERVICES_API,
  SERVICE_PRICEBOOK_MODELS_API,
  SERVICE_IMPORT_API,
  SERVICE_IMPORT_PREVIEW_API,
  SERVICE_IMPORT_COMMIT_API,
  serviceCustomerHref,
  serviceJobHref,
  serviceInvoiceHref,
} from "./_b_routes";

export const SERVICE_SEQUENCE_KINDS = ["job", "estimate", "invoice", "customer"] as const;
export type ServiceSequenceKind = (typeof SERVICE_SEQUENCE_KINDS)[number];

export const SERVICE_ROLES = ["technician", "advisor", "dispatcher", "office", "manager"] as const;
export type ServiceRole = (typeof SERVICE_ROLES)[number];

export type ServiceTenantAuth = {
  tenantId: string;
  userId: string;
  username: string;
  techId?: string | null;
  serviceRole: ServiceRole;
};

/**
 * A's auth.ts: requireProductSession("service") → requireApiTenantScope →
 * requireExplicitTenantForWrite + requireSingleTenantScope (combined "All" → 400).
 * Product id is cast until A adds "service" to PRODUCT_ACCESS_IDS.
 */
export async function requireServiceTenant(
  request: Request
): Promise<{ ok: true } & ServiceTenantAuth | { ok: false; response: NextResponse }> {
  const gated = await requireProductSession("service" as ProductAccessId);
  if (!gated.ok) return gated;
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped;
  const picked = requireExplicitTenantForWrite(scoped.tenant, request);
  if (!picked.ok) return picked;
  const single = requireSingleTenantScope(scoped.scope);
  if (!single.ok) return single;
  const tenantId = String((scoped.scope.primary && scoped.scope.primary.id) || "").trim();
  if (!tenantId) {
    return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
  }
  const sessionTenant: SessionTenant | null = scoped.tenant
    ? {
        ...scoped.tenant,
        tenantId: tenantId,
        tenantCompanyTag: scoped.scope.primary.tag,
        tenantName: scoped.scope.primary.name,
      }
    : null;
  if (!sessionTenant) {
    return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
  }
  return {
    ok: true,
    tenantId: tenantId,
    userId: gated.userId,
    username: gated.username,
    techId: null,
    serviceRole: "office",
  };
}

export function getSql() {
  return getAppSql();
}

export const SERVICE_SETUP_TODO =
  "TODO(backend): apply app/lib/service/owner-setup.sql as the database owner and GRANT the app role.";

export const SERVICE_GENERIC_SETUP =
  "AskMike Service setup/permissions are incomplete. Ask the database owner to apply app/lib/service/owner-setup.sql.";

const SQLSTATE_UNDEFINED_TABLE = "42P01";
const SQLSTATE_INSUFFICIENT_PRIVILEGE = "42501";
const SQLSTATE_UNDEFINED_COLUMN = "42703";
const SQLSTATE_UNIQUE_VIOLATION = "23505";
const SQLSTATE_FOREIGN_KEY = "23503";

export class ServiceClientError extends Error {
  readonly status: number;
  readonly name = "ServiceClientError";
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function serviceClientError(status: number, message: string): ServiceClientError {
  return new ServiceClientError(status, message);
}

export function isServiceClientError(value: unknown): value is ServiceClientError {
  if (value instanceof ServiceClientError) return true;
  if (!value || typeof value !== "object") return false;
  const row = value as { name?: unknown; status?: unknown };
  return row.name === "ServiceClientError" && typeof row.status === "number";
}

function errorMessage(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) {
    return String((e as { message?: unknown }).message || "");
  }
  return String(e == null ? "" : e);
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

export function isServiceMissingRelation(e: unknown): boolean {
  if (serviceSqlState(e) === SQLSTATE_UNDEFINED_TABLE) return true;
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur != null; depth++) {
    const msg = errorMessage(cur).toLowerCase();
    if (/column ["']?.+["']? does not exist/.test(msg)) return false;
    if (msg.indexOf("undefined table") >= 0) return true;
    if (/relation ["']?.+["']? does not exist/.test(msg)) return true;
    cur = cur && typeof cur === "object" ? (cur as { cause?: unknown }).cause : undefined;
  }
  return false;
}

export function isServicePermissionError(e: unknown): boolean {
  if (serviceSqlState(e) === SQLSTATE_INSUFFICIENT_PRIVILEGE) return true;
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur != null; depth++) {
    if (errorMessage(cur).toLowerCase().indexOf("permission denied") >= 0) return true;
    cur = cur && typeof cur === "object" ? (cur as { cause?: unknown }).cause : undefined;
  }
  return false;
}

export function isServiceUniqueViolation(e: unknown): boolean {
  return serviceSqlState(e) === SQLSTATE_UNIQUE_VIOLATION;
}

export function isServiceForeignKeyViolation(e: unknown): boolean {
  return serviceSqlState(e) === SQLSTATE_FOREIGN_KEY;
}

export function isServiceSetupClassified(e: unknown): boolean {
  const code = serviceSqlState(e);
  if (code === SQLSTATE_UNDEFINED_TABLE || code === SQLSTATE_INSUFFICIENT_PRIVILEGE || code === SQLSTATE_UNDEFINED_COLUMN) {
    return true;
  }
  const msg = errorMessage(e);
  if (msg.indexOf("TODO(backend)") === 0) return true;
  return isServiceMissingRelation(e) || isServicePermissionError(e);
}

export function serviceSetupError(cause?: unknown): Error {
  const out = thrownSetupError(todoSetupMessage(errorMessage(cause), SERVICE_SETUP_TODO), cause) as Error & {
    code?: string;
  };
  const code = serviceSqlState(cause);
  if (code) out.code = code;
  return out;
}

export function wrapServiceDb<T>(fn: () => Promise<T>): Promise<T> {
  return fn().catch(function (e: unknown) {
    if (isServiceClientError(e) || isClientError(e)) throw e;
    if (isServiceUniqueViolation(e)) {
      throw serviceClientError(409, "That record already exists");
    }
    if (isServiceForeignKeyViolation(e)) {
      throw serviceClientError(400, "Related record was not found");
    }
    if (isServiceSetupClassified(e)) throw serviceSetupError(e);
    throw e;
  });
}

function jsonBody(error: string): { error: string } {
  return { error: error };
}

const SERVICE_CLIENT_400 = new Set([
  "Select a tenant",
  PICK_ONE_TENANT,
  "Name is required",
  "Address is required",
  "SKU is required",
  "Customer is required",
  "Location is required",
  "Invalid customer type",
  "Invalid category",
  "Invalid unit",
  "Part is required",
  "Model is required",
  "File is required",
  "File is too large",
  "Too many rows",
  "Save the ServiceTitan export as CSV and upload that",
  "Mapping is required",
  "Entity is required",
  "Unknown import entity",
  "CSV has no header row",
  "Required column is not mapped",
  "Customer not found",
  "Location not found",
  "Equipment not found",
  "Part not found",
  "Service not found",
  "Model not found",
  "That SKU is already in use",
  "That record already exists",
  "Related record was not found",
  "Cannot delete an item that is still used",
  "Qty must be greater than 0",
]);

const SERVICE_CLIENT_404 = new Set([
  "Customer not found",
  "Location not found",
  "Equipment not found",
  "Part not found",
  "Service not found",
  "Model not found",
  "Import batch not found",
]);

const SERVICE_CLIENT_409 = new Set([
  "That SKU is already in use",
  "That record already exists",
  "Cannot delete an item that is still used",
]);

export function serviceHttpResponse(e: unknown, logLabel: string): NextResponse {
  if (isServiceClientError(e) || isClientError(e)) {
    return NextResponse.json(jsonBody(e.message), { status: e.status });
  }
  const message = errorMessage(e);
  if (SERVICE_CLIENT_404.has(message)) {
    return NextResponse.json(jsonBody(message), { status: 404 });
  }
  if (SERVICE_CLIENT_409.has(message)) {
    return NextResponse.json(jsonBody(message), { status: 409 });
  }
  if (SERVICE_CLIENT_400.has(message)) {
    return NextResponse.json(jsonBody(message), { status: 400 });
  }
  if (message.indexOf("TODO(backend)") === 0 || isServiceSetupClassified(e)) {
    logMaskedSetupError(logLabel, e);
    return NextResponse.json(jsonBody(SERVICE_GENERIC_SETUP), { status: 503 });
  }
  return internalErrorResponse(e, logLabel);
}

export type ServiceQueryFn = (text: string, values: unknown[]) => Promise<unknown>;

let queryOverride: ServiceQueryFn | null = null;

export function setServiceQueryForTests(fn: ServiceQueryFn | null) {
  queryOverride = fn;
}

function asRows(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw as Record<string, unknown>[];
  if (raw && typeof raw === "object" && Array.isArray((raw as { rows?: unknown[] }).rows)) {
    return (raw as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

export async function runServiceSql(text: string, values: unknown[]): Promise<Record<string, unknown>[]> {
  if (queryOverride) return asRows(await queryOverride(text, values));
  const sql = getSql() as {
    query?: (q: string, p?: unknown[]) => Promise<unknown>;
  } & ((q: string, p?: unknown[]) => Promise<unknown>);
  const result = typeof sql.query === "function" ? await sql.query(text, values) : await sql(text, values);
  return asRows(result);
}

export async function probeServiceBSchema(): Promise<void> {
  await wrapServiceDb(async function () {
    await runServiceSql("SELECT 1 FROM public.service_customers LIMIT 0", []);
    await runServiceSql("SELECT 1 FROM public.service_locations LIMIT 0", []);
    await runServiceSql("SELECT 1 FROM public.service_installed_equipment LIMIT 0", []);
    await runServiceSql("SELECT 1 FROM public.service_parts LIMIT 0", []);
    await runServiceSql("SELECT 1 FROM public.service_services LIMIT 0", []);
    await runServiceSql("SELECT 1 FROM public.service_equipment_models LIMIT 0", []);
    await runServiceSql("SELECT 1 FROM public.service_import_batches LIMIT 0", []);
  });
}

const SEQUENCE_START: Record<ServiceSequenceKind, number> = {
  customer: 1001,
  job: 1042,
  estimate: 3101,
  invoice: 5518,
};

export function nextNumberQuery(tenantId: string, kind: ServiceSequenceKind): { text: string; values: unknown[] } {
  const start = SEQUENCE_START[kind] || 1;
  return {
    text:
      "INSERT INTO public.service_sequences (tenant_id, kind, next_value) " +
      "VALUES ($1::uuid, $2::text, $3::bigint) " +
      "ON CONFLICT (tenant_id, kind) DO UPDATE SET next_value = public.service_sequences.next_value + 1 " +
      "RETURNING next_value - 1 AS number",
    values: [tenantId, kind, start + 1],
  };
}

export async function nextNumber(tenantId: string, kind: ServiceSequenceKind): Promise<number> {
  if (SERVICE_SEQUENCE_KINDS.indexOf(kind) < 0) {
    throw serviceClientError(400, "Entity is required");
  }
  return wrapServiceDb(async function () {
    const q = nextNumberQuery(tenantId, kind);
    const rows = await runServiceSql(q.text, q.values);
    const n = Number(rows[0] && rows[0].number);
    if (!Number.isFinite(n)) throw serviceSetupError();
    return n;
  });
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isServiceUuid(value: unknown): boolean {
  return UUID_RE.test(String(value || "").trim());
}

export function requireUuid(value: unknown, message: string): string {
  const id = String(value == null ? "" : value).trim();
  if (!UUID_RE.test(id)) throw serviceClientError(400, message);
  return id;
}

export function sqlPlaceholders(sql: string): number[] {
  const found = new Set<number>();
  const re = /\$(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql))) found.add(Number(m[1]));
  return Array.from(found).sort(function (a, b) {
    return a - b;
  });
}

/** Tests: every bound $n is referenced and typed ($n::uuid / ::text / …). */
export function assertServiceSqlBinds(text: string, values: unknown[]): void {
  const used = sqlPlaceholders(text);
  const n = values.length;
  const expected: number[] = [];
  for (let i = 1; i <= n; i++) expected.push(i);
  const max = Math.max(used.length, expected.length);
  for (let i = 0; i < max; i++) {
    const want = expected[i];
    const got = used[i];
    if (got !== want) {
      const err = new Error("could not determine data type of parameter $" + (want || got));
      (err as { code?: string }).code = "42P18";
      throw err;
    }
    if (!new RegExp("\\$" + want + "::").test(text)) {
      const err = new Error("could not determine data type of parameter $" + want);
      (err as { code?: string }).code = "42P18";
      throw err;
    }
  }
}

export function fakeServiceSql(handler: (text: string, values: unknown[]) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>) {
  return async function (text: string, values: unknown[]) {
    assertServiceSqlBinds(text, values);
    return handler(text, values);
  };
}
