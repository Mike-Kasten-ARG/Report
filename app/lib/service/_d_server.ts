/**
 * STREAM D server-only contract shims — swap for app/lib/service/{auth,db}.ts
 * when Coder 1's PR 1 lands. Signatures match SPEC §(d) and the header of
 * `_d_contract_shims.ts`. Do not import this file from client components.
 */

import { NextResponse } from "next/server";
import { getSql } from "../db";
import {
  requireProductSession,
  type SessionTenant,
} from "../auth/sessionTenant";
import {
  requireApiTenantScope,
  requireExplicitTenantForWrite,
  requireSingleTenantScope,
  type TenantScope,
} from "../tenant-scope";
import type { ProductAccessId } from "../auth/productAccess";
import { curatedRouteErrorResponse } from "../http/curatedRouteError";
import {
  SERVICE_CLIENT_400,
  SERVICE_CLIENT_404,
  SERVICE_GENERIC_SETUP,
  SERVICE_PRODUCT_ID,
  type SequenceKind,
  type ServiceRole,
} from "./_d_contract_shims";

export type ServiceSql = {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<Record<string, unknown>[]>;
};

let sqlOverride: ServiceSql | null = null;

export function setServiceSqlForTests(sql: ServiceSql | null): void {
  sqlOverride = sql;
}

export function getServiceSql(): ServiceSql {
  if (sqlOverride) return sqlOverride;
  return getSql() as unknown as ServiceSql;
}

export type ServiceTenantOk = {
  ok: true;
  tenantId: string;
  username: string;
  userId: string;
  techId: string | null;
  serviceRole: ServiceRole;
  tenant: SessionTenant;
  scope: TenantScope;
};

export type ServiceTenantErr = { ok: false; response: NextResponse };

/**
 * Single-tenant reads and writes. Combined / All → 400 Pick one tenant.
 * Product id is "service" (masterOnly). Until A adds it to PRODUCT_ACCESS_IDS,
 * requireProductSession("service") 403s for everyone — tests mock this helper.
 */
let requireServiceTenantOverride: ((request: Request) => Promise<ServiceTenantOk | ServiceTenantErr>) | null = null;

export function setRequireServiceTenantForTests(
  fn: ((request: Request) => Promise<ServiceTenantOk | ServiceTenantErr>) | null
): void {
  requireServiceTenantOverride = fn;
}

export async function requireServiceTenant(request: Request): Promise<ServiceTenantOk | ServiceTenantErr> {
  if (requireServiceTenantOverride) return requireServiceTenantOverride(request);
  const gated = await requireProductSession(SERVICE_PRODUCT_ID as unknown as ProductAccessId);
  if (!gated.ok) return gated;
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped;
  const picked = requireExplicitTenantForWrite(scoped.tenant, request);
  if (!picked.ok) return picked;
  const single = requireSingleTenantScope(scoped.scope);
  if (!single.ok) return single;
  const tenant = scoped.tenant
    ? {
        ...scoped.tenant,
        tenantId: scoped.scope.primary.id,
        tenantCompanyTag: scoped.scope.primary.tag,
        tenantName: scoped.scope.primary.name,
      }
    : null;
  if (!tenant || !tenant.tenantId) {
    return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
  }
  let techId: string | null = null;
  let serviceRole: ServiceRole = "office";
  try {
    const sql = getServiceSql();
    const rows = await sql`
      SELECT id, service_role
      FROM public.service_technicians
      WHERE tenant_id = ${tenant.tenantId}::uuid
        AND user_id = ${gated.userId}::uuid
        AND deleted_at IS NULL
      LIMIT 1
    `;
    if (rows[0]) {
      techId = String(rows[0].id);
      const role = String(rows[0].service_role || "");
      if (role === "technician" || role === "advisor" || role === "dispatcher" || role === "office" || role === "manager") {
        serviceRole = role;
      }
    }
  } catch {
    techId = null;
    serviceRole = "office";
  }
  return {
    ok: true,
    tenantId: tenant.tenantId,
    username: gated.username,
    userId: gated.userId,
    techId: techId,
    serviceRole: serviceRole,
    tenant: tenant,
    scope: scoped.scope,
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
  estimate: 3101,
  invoice: 5518,
  customer: 1,
};

export async function nextNumber(tenantId: string, kind: SequenceKind): Promise<number> {
  const sql = getServiceSql();
  const updated = await sql`
    UPDATE public.service_sequences
    SET next_value = next_value + 1
    WHERE tenant_id = ${tenantId}::uuid AND kind = ${kind}
    RETURNING next_value - 1 AS n
  `;
  if (updated[0] && updated[0].n != null) return Number(updated[0].n);
  const start = SEQUENCE_START[kind] || 1;
  const inserted = await sql`
    INSERT INTO public.service_sequences (tenant_id, kind, next_value)
    VALUES (${tenantId}::uuid, ${kind}, ${start + 1})
    ON CONFLICT (tenant_id, kind) DO UPDATE
      SET next_value = public.service_sequences.next_value + 1
    RETURNING next_value - 1 AS n
  `;
  return Number(inserted[0] && inserted[0].n != null ? inserted[0].n : start);
}

export async function probeServiceSchema(): Promise<void> {
  const sql = getServiceSql();
  await sql`SELECT 1 FROM public.service_jobs LIMIT 0`;
  await sql`SELECT 1 FROM public.service_estimates LIMIT 0`;
  await sql`SELECT 1 FROM public.service_invoices LIMIT 0`;
}

function isSetupMessage(msg: string): boolean {
  const text = String(msg || "");
  if (text.indexOf("TODO(backend)") === 0) return true;
  const lower = text.toLowerCase();
  if (lower.indexOf("permission denied") >= 0) return true;
  if (lower.indexOf("does not exist") >= 0 && (lower.indexOf("relation") >= 0 || lower.indexOf("table") >= 0)) {
    return true;
  }
  return false;
}

export function serviceHttpResponse(err: unknown, logLabel: string): NextResponse {
  return curatedRouteErrorResponse(err, logLabel, {
    client400: SERVICE_CLIENT_400,
    client404: SERVICE_CLIENT_404,
    setupCopy: SERVICE_GENERIC_SETUP,
    isSetup: function (_e: unknown, msg: string) {
      return isSetupMessage(msg);
    },
  });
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

export function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

export function iso(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value));
  if (!isNaN(d.getTime())) return d.toISOString();
  return null;
}

export function ymd(value: unknown): string | null {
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
