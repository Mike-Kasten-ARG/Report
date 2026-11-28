/**
 * Per-membership field grants (AskMike Service "View cost & margin").
 * Storage: public.membership_field_permissions.allowed_fields jsonb.
 * A row or key is only an explicit override. No row / no key → caller uses the role default.
 *
 * NO runtime DDL. Previews and prod share the prod DB; app code never creates this table.
 * Missing table (42P01): reads return {}; writes throw FieldPermissionsNotProvisionedError.
 */

import { getSql } from "../db";

export const VIEW_COST_MARGIN_FIELD = "viewCostMargin";
export const FIELD_PERMISSIONS_NOT_PROVISIONED = "field permissions not provisioned";
export const SELF_USER_WRITE_ERROR = "You cannot change your own user record.";

export type FieldSql = (query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

export class FieldPermissionsNotProvisionedError extends Error {
  readonly status = 503;
  constructor() {
    super(FIELD_PERMISSIONS_NOT_PROVISIONED);
    this.name = "FieldPermissionsNotProvisionedError";
  }
}

export function isFieldPermissionsNotProvisioned(e: unknown): e is FieldPermissionsNotProvisionedError {
  if (e instanceof FieldPermissionsNotProvisionedError) return true;
  if (!e || typeof e !== "object") return false;
  const row = e as { name?: unknown; message?: unknown; status?: unknown };
  return row.name === "FieldPermissionsNotProvisionedError" || row.message === FIELD_PERMISSIONS_NOT_PROVISIONED;
}

function sqlState(e: unknown): string {
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur && typeof cur === "object"; depth++) {
    const row = cur as { code?: unknown; sqlstate?: unknown; cause?: unknown };
    const raw = String(row.code || row.sqlstate || "").trim().toUpperCase();
    if (/^[0-9A-Z]{5}$/.test(raw)) return raw;
    cur = row.cause;
  }
  return "";
}

export function isUndefinedTable(e: unknown): boolean {
  if (sqlState(e) === "42P01") return true;
  const msg = String((e && typeof e === "object" && "message" in e ? (e as { message?: unknown }).message : e) || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function getFieldSql(): FieldSql {
  return async function (query: string, params?: unknown[]) {
    const sql = getSql() as unknown as {
      (q: string, p?: unknown[]): Promise<unknown>;
      query?: (q: string, p?: unknown[]) => Promise<unknown>;
    };
    const res = typeof sql.query === "function" ? await sql.query(query, params || []) : await sql(query, params || []);
    if (Array.isArray(res)) return res as Record<string, unknown>[];
    const rows = res && typeof res === "object" ? (res as { rows?: unknown }).rows : null;
    return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  };
}

export function parseAllowedFields(value: unknown): Record<string, boolean> {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: Record<string, boolean> = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (src[key] === true) out[key] = true;
    else if (src[key] === false) out[key] = false;
  }
  return out;
}

/** Load one membership's allowed_fields. Missing table or missing row → {}. */
export async function load(sql: FieldSql, userId: string, tenantId: string): Promise<Record<string, boolean>> {
  const uid = String(userId || "").trim();
  const tid = String(tenantId || "").trim();
  if (!uid || !tid) return {};
  try {
    const rows = await sql(
      "SELECT allowed_fields FROM public.membership_field_permissions WHERE user_id = $1::uuid AND tenant_id = $2::uuid LIMIT 1",
      [uid, tid]
    );
    if (!rows[0]) return {};
    return parseAllowedFields(rows[0].allowed_fields);
  } catch (e) {
    if (isUndefinedTable(e)) return {};
    throw e;
  }
}

/** Load every membership row. Missing table → {}. */
export async function loadAllFlags(
  sql: FieldSql
): Promise<Record<string, Record<string, Record<string, boolean>>>> {
  const out: Record<string, Record<string, Record<string, boolean>>> = {};
  try {
    const rows = await sql("SELECT user_id, tenant_id, allowed_fields FROM public.membership_field_permissions", []);
    for (let i = 0; i < rows.length; i++) {
      const userId = String(rows[i].user_id || "").trim();
      const tenantId = String(rows[i].tenant_id || "").trim();
      if (!userId || !tenantId) continue;
      if (!out[userId]) out[userId] = {};
      out[userId][tenantId] = parseAllowedFields(rows[i].allowed_fields);
    }
    return out;
  } catch (e) {
    if (isUndefinedTable(e)) return {};
    throw e;
  }
}

/** Load every membership row for a tenant. Missing table → {}. */
export async function loadTenantFlags(sql: FieldSql, tenantId: string): Promise<Record<string, Record<string, boolean>>> {
  const tid = String(tenantId || "").trim();
  const out: Record<string, Record<string, boolean>> = {};
  if (!tid) return out;
  try {
    const rows = await sql(
      "SELECT user_id, allowed_fields FROM public.membership_field_permissions WHERE tenant_id = $1::uuid",
      [tid]
    );
    for (let i = 0; i < rows.length; i++) {
      const userId = String(rows[i].user_id || "").trim();
      if (!userId) continue;
      out[userId] = parseAllowedFields(rows[i].allowed_fields);
    }
    return out;
  } catch (e) {
    if (isUndefinedTable(e)) return {};
    throw e;
  }
}

/**
 * Single-statement upsert. INSERT … ON CONFLICT (user_id, tenant_id) DO UPDATE
 * SET allowed_fields = jsonb_set(...), updated_at = now().
 */
export async function setFlag(
  sql: FieldSql,
  userId: string,
  tenantId: string,
  field: string,
  value: boolean
): Promise<void> {
  const uid = String(userId || "").trim();
  const tid = String(tenantId || "").trim();
  const key = String(field || "").trim();
  if (!uid || !tid || !key) return;
  try {
    await sql(
      "INSERT INTO public.membership_field_permissions (user_id, tenant_id, allowed_fields, updated_at) " +
        "VALUES ($1::uuid, $2::uuid, jsonb_build_object($3::text, to_jsonb($4::boolean)), now()) " +
        "ON CONFLICT (user_id, tenant_id) DO UPDATE SET " +
        "allowed_fields = jsonb_set(" +
        "CASE WHEN jsonb_typeof(membership_field_permissions.allowed_fields) = 'object' " +
        "THEN membership_field_permissions.allowed_fields ELSE '{}'::jsonb END, " +
        "ARRAY[$3::text], to_jsonb($4::boolean), true), " +
        "updated_at = now()",
      [uid, tid, key, !!value]
    );
  } catch (e) {
    if (isUndefinedTable(e)) throw new FieldPermissionsNotProvisionedError();
    throw e;
  }
}

/** Reset to default: allowed_fields - field. No row → no-op. */
export async function clearFlag(sql: FieldSql, userId: string, tenantId: string, field: string): Promise<void> {
  const uid = String(userId || "").trim();
  const tid = String(tenantId || "").trim();
  const key = String(field || "").trim();
  if (!uid || !tid || !key) return;
  try {
    await sql(
      "UPDATE public.membership_field_permissions SET allowed_fields = CASE WHEN jsonb_typeof(allowed_fields) = 'object' " +
        "THEN allowed_fields - $3::text ELSE allowed_fields END, updated_at = now() " +
        "WHERE user_id = $1::uuid AND tenant_id = $2::uuid",
      [uid, tid, key]
    );
  } catch (e) {
    if (isUndefinedTable(e)) throw new FieldPermissionsNotProvisionedError();
    throw e;
  }
}

export function selfUserWriteError(actorUserId: string | null | undefined, targetUserId: string | null | undefined): string | null {
  const actor = String(actorUserId || "").trim();
  const target = String(targetUserId || "").trim();
  if (actor && target && actor === target) return SELF_USER_WRITE_ERROR;
  return null;
}
