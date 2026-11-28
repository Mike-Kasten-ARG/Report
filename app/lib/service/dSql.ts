/**
 * Stream D test SQL injection + row helpers. A's db.ts has no test override;
 * stores read through getSql() here so PGlite tests do not edit A's file.
 */

import {
  dateOrNull,
  getSql as getServiceSql,
  isoOrNull,
  serviceClientError,
  type ServiceSql,
} from "./db";

export type { ServiceSql };
export { nextNumber, SERVICE_SEQUENCE_START, serviceClientError, serviceHttpResponse, serviceTenantSql } from "./db";

export const SERVICE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Path ids: invalid UUID is 404 so Postgres never 500s on 22P02. */
export function requireUuid(value: unknown, notFound = "Not found"): string {
  const s = String(value == null ? "" : value).trim();
  if (!SERVICE_UUID_RE.test(s)) throw serviceClientError(404, notFound);
  return s;
}

/** Body ids: invalid UUID is 400. */
export function requireUuidParam(value: unknown, message: string): string {
  const s = String(value == null ? "" : value).trim();
  if (!SERVICE_UUID_RE.test(s)) throw serviceClientError(400, message);
  return s;
}

/**
 * Cents-exact money. At most 2 decimal places, 0 < n ≤ numeric(12,2).
 * D4: negatives (refunds) are 400 until v1.1.
 */
export function parseMoneyAmount(value: unknown): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw serviceClientError(400, "amount must be a non-zero number");
    value = String(value);
  }
  const raw = String(value == null ? "" : value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw serviceClientError(400, "amount must be a positive number with at most 2 decimal places");
  }
  const n = Number(raw);
  if (!(n > 0) || n > 9999999999.99) {
    throw serviceClientError(400, "amount must be a non-zero number");
  }
  return n;
}

let sqlOverride: ServiceSql | null = null;

export function setServiceSqlForTests(sql: ServiceSql | null): void {
  sqlOverride = sql;
}

export function getSql(): ServiceSql {
  return sqlOverride || getServiceSql();
}

export function num(value: unknown, fallback = 0): number {
  if (value == null || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

export function iso(value: unknown): string | null {
  return isoOrNull(value);
}

export function ymd(value: unknown): string | null {
  return dateOrNull(value);
}

/**
 * Bind a Postgres timestamptz as text so CAS compares µs, not a JS Date (ms).
 * SELECT the column as `updated_at::text` and pass that string here.
 */
export function casTimestamp(value: unknown): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  throw serviceClientError(409, "Estimate was updated by another request");
}

export function newServiceId(): string {
  const cryptoObj = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") return cryptoObj.randomUUID();
  return "00000000-0000-4000-8000-000000000000";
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

export function requestClientIp(request: Request | null | undefined): string | null {
  if (!request) return null;
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0] ? forwarded.split(",")[0].trim() : "";
  return first || request.headers.get("x-real-ip") || request.headers.get("cf-connecting-ip") || null;
}
