import { todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";
import { isUuid, newId } from "../askSaved/ids";
import {
  ASK_SEND_RATE_DAY_MAX,
  ASK_SEND_RATE_DAY_MS,
  ASK_SEND_RATE_WINDOW_MAX,
  ASK_SEND_RATE_WINDOW_MS,
  type AskSendSurface,
} from "./types";

/** Two-key advisory lock namespace so per-user locks do not collide with AR. */
export const ASK_SEND_LOCK_NS = 872011;

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const ASK_SEND_LOG_SETUP_TODO =
  "TODO(backend): create public.ask_mike_send_log as the database owner (see app/lib/askSendToMe/schema.sql), then GRANT SELECT/INSERT/UPDATE to the app role.";

export function askSendLogDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, ASK_SEND_LOG_SETUP_TODO);
}

let probeState: "unknown" | "ok" | "missing" = "unknown";
let sqlForTests: any = null;

export function setAskSendSqlForTests(sql: unknown) {
  sqlForTests = sql;
  probeState = "unknown";
}

function askSendSql() {
  return sqlForTests || getSql();
}

/** Probe-only. Owner SQL creates the table. The app role must not CREATE TABLE. */
export async function probeAskSendLogSchema(): Promise<boolean> {
  if (probeState === "ok") return true;
  if (probeState === "missing") return false;
  const sql = askSendSql();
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

export type ReserveAskSendInput = {
  userId: string;
  tenantId?: string | null;
  surface: AskSendSurface;
  scopeKey: string;
  turnCount: number;
  toEmailHash: string | null;
  now?: Date;
};

export type ReserveAskSendResult =
  | { ok: true; id: string }
  | { ok: false; reason: "rate_limited" };

function requireTxn(sql: any) {
  if (!sql || typeof sql.transaction !== "function") {
    throw new Error(askSendLogDbSetupError(new Error("sql.transaction is required")));
  }
}

/**
 * One transaction: per-user xact lock, count reserved+sent, insert reserved or deny.
 * Callers commit (transaction returns) before talking to Resend.
 */
export async function reserveAskSendSlot(input: ReserveAskSendInput): Promise<ReserveAskSendResult> {
  const present = await probeAskSendLogSchema();
  if (!present) throw new Error(askSendLogDbSetupError());
  const sql = askSendSql();
  requireTxn(sql);
  const userId = String(input.userId || "").trim();
  if (!userId) throw new Error(askSendLogDbSetupError(new Error("user id required")));
  const id = newId();
  const tenantId = isUuid(input.tenantId) ? String(input.tenantId).trim() : null;
  const now = input.now || new Date();
  const windowSince = new Date(now.getTime() - ASK_SEND_RATE_WINDOW_MS).toISOString();
  const daySince = new Date(now.getTime() - ASK_SEND_RATE_DAY_MS).toISOString();
  try {
    const results = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(${ASK_SEND_LOCK_NS}::int, hashtext(${userId}))`,
      sql`
        WITH counted AS (
          SELECT
            COUNT(*) FILTER (WHERE created_at >= ${windowSince}::timestamptz)::int AS window_n,
            COUNT(*) FILTER (WHERE created_at >= ${daySince}::timestamptz)::int AS day_n
          FROM public.ask_mike_send_log
          WHERE user_id = ${userId}
            AND status IN ('reserved', 'sent')
        ),
        inserted AS (
          INSERT INTO public.ask_mike_send_log (
            id, user_id, tenant_id, surface, scope_key, turn_count, to_email_hash, resend_id, status, created_at
          )
          SELECT
            ${id}::uuid,
            ${userId},
            ${tenantId},
            ${input.surface},
            ${String(input.scopeKey || "")},
            ${Math.max(0, Math.floor(Number(input.turnCount) || 0))},
            ${input.toEmailHash ? String(input.toEmailHash) : null},
            NULL,
            'reserved',
            ${now.toISOString()}::timestamptz
          FROM counted
          WHERE counted.window_n < ${ASK_SEND_RATE_WINDOW_MAX}
            AND counted.day_n < ${ASK_SEND_RATE_DAY_MAX}
          RETURNING id
        )
        SELECT id FROM inserted
      `,
    ]);
    const inserted = Array.isArray(results) ? results[1] : null;
    const row = inserted && inserted[0] ? inserted[0] : null;
    const reservedId = row && (row.id || row.ID) ? String(row.id || row.ID) : "";
    if (!reservedId) return { ok: false, reason: "rate_limited" };
    return { ok: true, id: reservedId };
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askSendLogDbSetupError(e));
    }
    throw e;
  }
}

export async function finalizeAskSendLog(opts: {
  id: string;
  status: "sent" | "failed";
  resendId?: string | null;
}): Promise<void> {
  const present = await probeAskSendLogSchema();
  if (!present) throw new Error(askSendLogDbSetupError());
  const sql = askSendSql();
  const id = String(opts.id || "").trim();
  if (!id) return;
  try {
    await sql`
      UPDATE public.ask_mike_send_log
      SET status = ${opts.status},
          resend_id = ${opts.resendId ? String(opts.resendId) : null}
      WHERE id = ${id}::uuid
        AND status = 'reserved'
    `;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(askSendLogDbSetupError(e));
    }
    throw e;
  }
}
