import { getSql } from "../db";
import { isUuid, newId } from "../askSaved/ids";
import type { AskSendStatus, AskSendSurface } from "./types";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function askSendLogDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.ask_mike_send_log as the database owner (see app/lib/askSendToMe/schema.sql), then GRANT SELECT/INSERT to the app role. " +
    (msg || "table is missing")
  );
}

let probeState: "unknown" | "ok" | "missing" = "unknown";

/** Probe-only. Owner SQL creates the table. The app role must not CREATE TABLE. */
export async function probeAskSendLogSchema(): Promise<boolean> {
  if (probeState === "ok") return true;
  if (probeState === "missing") return false;
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.ask_mike_send_log LIMIT 0`;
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

export function resetAskSendLogProbeForTests() {
  probeState = "unknown";
}

export async function countAskSendLogSince(userId: string, since: Date): Promise<number> {
  const owner = String(userId || "").trim();
  if (!owner) return 0;
  const present = await probeAskSendLogSchema();
  if (!present) throw new Error(askSendLogDbSetupError());
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT COUNT(*)::int AS n
      FROM public.ask_mike_send_log
      WHERE user_id = ${owner}
        AND created_at >= ${since.toISOString()}::timestamptz
    `;
    const n = rows && rows[0] ? Number((rows[0] as { n?: unknown }).n) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askSendLogDbSetupError(e));
    }
    throw e;
  }
}

export async function insertAskSendLog(row: {
  userId: string;
  tenantId?: string | null;
  surface: AskSendSurface;
  scopeKey: string;
  turnCount: number;
  toEmailHash: string;
  resendId?: string | null;
  status: AskSendStatus;
  createdAt?: Date;
}): Promise<string> {
  const present = await probeAskSendLogSchema();
  if (!present) throw new Error(askSendLogDbSetupError());
  const id = newId();
  const userId = String(row.userId || "").trim();
  const tenantId = isUuid(row.tenantId) ? String(row.tenantId).trim() : null;
  const sql = getSql();
  try {
    await sql`
      INSERT INTO public.ask_mike_send_log (
        id, user_id, tenant_id, surface, scope_key, turn_count, to_email_hash, resend_id, status, created_at
      ) VALUES (
        ${id}::uuid,
        ${userId},
        ${tenantId},
        ${row.surface},
        ${String(row.scopeKey || "")},
        ${Math.max(0, Math.floor(Number(row.turnCount) || 0))},
        ${String(row.toEmailHash || "")},
        ${row.resendId ? String(row.resendId) : null},
        ${row.status},
        ${ (row.createdAt || new Date()).toISOString() }::timestamptz
      )
    `;
    return id;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askSendLogDbSetupError(e));
    }
    throw e;
  }
}
