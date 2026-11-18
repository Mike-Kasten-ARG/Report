import { todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";
import { isUuid } from "../dashboards/ids";
import type { GroupDefaultPref } from "./catalog";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const GROUP_DEFAULT_SETUP_TODO =
  "TODO(backend): create public.user_group_default_report as the database owner (see app/lib/groupDefaultReport/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to authenticator.";

export const GROUP_DEFAULT_SETUP_PUBLIC =
  "Group default report isn't available yet. An administrator needs to finish setup.";

export function groupDefaultReportDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, GROUP_DEFAULT_SETUP_TODO);
}

function requireOwnerId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("Sign in is required to persist a group default");
  return id.slice(0, 80);
}

function requireGroupKey(value: unknown): string {
  const key = String(value || "").trim();
  if (!key) throw new Error("groupKey is required");
  return key.slice(0, 80);
}

function iso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

let probeState: "unknown" | "ok" | "missing" = "unknown";

type ScopeSql = ReturnType<typeof getSql>;
let sqlForTests: ScopeSql | null = null;

export function setGroupDefaultReportSqlForTests(sql: ScopeSql | null) {
  sqlForTests = sql;
}

export function resetGroupDefaultReportProbeForTests() {
  probeState = "unknown";
}

function scopeSql() {
  return sqlForTests || getSql();
}

/**
 * Probe-only. Owner SQL creates the table. authenticator must not CREATE TABLE
 * (no REFERENCES on users/tenants; a lazy CREATE with FKs fails at runtime).
 */
export async function probeGroupDefaultReportSchema(): Promise<boolean> {
  if (probeState === "ok") return true;
  if (probeState === "missing") return false;
  const sql = scopeSql();
  try {
    await sql`SELECT 1 FROM public.user_group_default_report LIMIT 0`;
    probeState = "ok";
    return true;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      probeState = "missing";
      return false;
    }
    throw e;
  }
}

function rowToPref(row: { group_key?: unknown; report_key?: unknown; updated_at?: unknown }): GroupDefaultPref | null {
  const groupKey = String(row.group_key || "").trim();
  const reportKey = String(row.report_key || "").trim();
  if (!groupKey || !reportKey) return null;
  return { groupKey: groupKey, reportKey: reportKey, updatedAt: iso(row.updated_at) };
}

export async function getGroupDefaultReport(
  tenantId: string,
  userId: string,
  groupKey: string
): Promise<GroupDefaultPref | null> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  const group = requireGroupKey(groupKey);
  const present = await probeGroupDefaultReportSchema();
  if (!present) return null;
  const sql = scopeSql();
  try {
    const rows = await sql`
      SELECT group_key, report_key, updated_at
      FROM public.user_group_default_report
      WHERE tenant_id = ${tenantId}::uuid
        AND user_id = ${owner}
        AND group_key = ${group}
      LIMIT 1
    `;
    const row = rows && rows[0];
    if (!row) return null;
    return rowToPref(row);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      probeState = "missing";
      return null;
    }
    throw e;
  }
}

export async function listGroupDefaultReports(tenantId: string, userId: string): Promise<GroupDefaultPref[]> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  const present = await probeGroupDefaultReportSchema();
  if (!present) return [];
  const sql = scopeSql();
  try {
    const rows = await sql`
      SELECT group_key, report_key, updated_at
      FROM public.user_group_default_report
      WHERE tenant_id = ${tenantId}::uuid
        AND user_id = ${owner}
    `;
    const out: GroupDefaultPref[] = [];
    if (!Array.isArray(rows)) return out;
    for (let i = 0; i < rows.length; i++) {
      const pref = rowToPref(rows[i]);
      if (pref) out.push(pref);
    }
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      probeState = "missing";
      return [];
    }
    throw e;
  }
}

export async function getGroupDefaultReportSafe(
  tenantId: string,
  userId: string,
  groupKey: string
): Promise<GroupDefaultPref | null> {
  try {
    return await getGroupDefaultReport(tenantId, userId, groupKey);
  } catch {
    return null;
  }
}

export async function listGroupDefaultReportsSafe(tenantId: string, userId: string): Promise<GroupDefaultPref[]> {
  try {
    return await listGroupDefaultReports(tenantId, userId);
  } catch {
    return [];
  }
}

export async function setGroupDefaultReport(opts: {
  tenantId: string;
  userId: string;
  groupKey: unknown;
  reportKey: unknown;
}): Promise<GroupDefaultPref> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(opts.userId);
  const groupKey = requireGroupKey(opts.groupKey);
  const reportKey = String(opts.reportKey || "").trim();
  if (!reportKey) throw new Error("reportKey is required");
  const present = await probeGroupDefaultReportSchema();
  if (!present) throw new Error(groupDefaultReportDbSetupError());
  const sql = scopeSql();
  try {
    const rows = await sql`
      INSERT INTO public.user_group_default_report (user_id, tenant_id, group_key, report_key, updated_at)
      VALUES (
        ${owner},
        ${opts.tenantId}::uuid,
        ${groupKey},
        ${reportKey},
        now()
      )
      ON CONFLICT (user_id, tenant_id, group_key)
      DO UPDATE SET report_key = EXCLUDED.report_key, updated_at = now()
      RETURNING group_key, report_key, updated_at
    `;
    const row = rows && rows[0];
    return {
      groupKey: groupKey,
      reportKey: reportKey,
      updatedAt: row ? iso(row.updated_at) : new Date().toISOString(),
    };
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      probeState = "missing";
      throw new Error(groupDefaultReportDbSetupError(e));
    }
    throw e;
  }
}

export async function clearGroupDefaultReport(tenantId: string, userId: string, groupKey: string): Promise<void> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  const group = requireGroupKey(groupKey);
  const present = await probeGroupDefaultReportSchema();
  if (!present) throw new Error(groupDefaultReportDbSetupError());
  const sql = scopeSql();
  try {
    await sql`
      DELETE FROM public.user_group_default_report
      WHERE tenant_id = ${tenantId}::uuid
        AND user_id = ${owner}
        AND group_key = ${group}
    `;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      probeState = "missing";
      throw new Error(groupDefaultReportDbSetupError(e));
    }
    throw e;
  }
}

export async function clearGroupDefaultReportSafe(tenantId: string, userId: string, groupKey: string): Promise<void> {
  try {
    await clearGroupDefaultReport(tenantId, userId, groupKey);
  } catch {
    // Resolve / GET must never fail because a stale row could not be cleared.
  }
}
