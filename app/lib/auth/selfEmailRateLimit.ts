/**
 * Self-serve email-change guards. Persistence is public.audit_events only
 * (no new table or column; warehouse tables are not modified).
 *
 * Email changes: 3 successful user.email_change rows / 24h per user.
 * Failed re-auth: 5 user.email_change_reauth_failed / 15 min per user, and
 * 20 / 15 min per client IP. IP is the first hop of x-forwarded-for (Vercel
 * sets that list; we do not use later hops or x-real-ip). If that header is
 * absent, request.ip (NextRequest) is the fallback. Stored as sha256 in
 * after_json.ipHash, never raw.
 *
 * Count errors (missing table, permission denied, anything else) fail closed.
 * Count-then-write is one transaction: pg_advisory_xact_lock(user id) then
 * the check-and-insert/update so parallel PATCHes cannot exceed the caps.
 */

import { createHash } from "node:crypto";
import { AUDIT_ACTIONS } from "../audit/actions";
import { getSql } from "../db";
import {
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_RATE_LIMITED,
  SELF_EMAIL_REAUTH_RATE_LIMITED,
  SELF_EMAIL_SAVE_UNAVAILABLE,
  userEmailAuditPayload,
} from "./userEmail";

export { SELF_EMAIL_RATE_LIMITED, SELF_EMAIL_REAUTH_RATE_LIMITED, SELF_EMAIL_SAVE_UNAVAILABLE };

export const SELF_EMAIL_CHANGE_RATE_MAX = 3;
export const SELF_EMAIL_CHANGE_RATE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const SELF_EMAIL_REAUTH_USER_MAX = 5;
export const SELF_EMAIL_REAUTH_IP_MAX = 20;
export const SELF_EMAIL_REAUTH_WINDOW_MS = 15 * 60 * 1000;
/** Two-key advisory lock namespace; do not collide with Ask-send 872011. */
export const SELF_EMAIL_LOCK_NS = 872012;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sqlTrue(value: unknown) {
  return value === true || value === "t" || value === "true" || value === "T";
}

export function trustedClientIp(request: Request): string {
  const forwarded = String(request.headers.get("x-forwarded-for") || "").trim();
  if (forwarded) return forwarded.split(",")[0].trim();
  const fromNext = (request as { ip?: unknown }).ip;
  if (typeof fromNext === "string" && fromNext.trim()) return fromNext.trim();
  return "";
}

export function hashClientIp(ip: string): string {
  const text = String(ip || "").trim();
  if (!text) return "";
  return createHash("sha256").update("self-email-reauth:" + text, "utf8").digest("hex");
}

export type SelfEmailGuardFail = {
  ok: false;
  status: 429 | 503;
  error: string;
};

function unavailable(): SelfEmailGuardFail {
  return { ok: false, status: 503, error: SELF_EMAIL_SAVE_UNAVAILABLE };
}

function requireUuid(userId: string): string | null {
  const id = String(userId || "").trim();
  if (!id || !UUID_RE.test(id)) return null;
  return id;
}

function requireTxn(sql: { transaction?: unknown }) {
  if (!sql || typeof sql.transaction !== "function") {
    throw new Error("sql.transaction is required");
  }
}

async function runLocked(
  sql: any,
  userId: string,
  query: Promise<unknown>
): Promise<unknown> {
  requireTxn(sql);
  const results = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(${SELF_EMAIL_LOCK_NS}::int, hashtext(${userId}))`,
    query,
  ]);
  return Array.isArray(results) ? results[1] : results;
}

function firstRow(rows: unknown): Record<string, unknown> | null {
  if (!Array.isArray(rows) || !rows[0] || typeof rows[0] !== "object") return null;
  return rows[0] as Record<string, unknown>;
}

export async function countRecentSelfEmailChanges(userId: string, now?: Date): Promise<number> {
  const id = requireUuid(userId);
  if (!id) throw new Error("self-email count: user id required");
  const at = now && !isNaN(now.getTime()) ? now : new Date();
  const since = new Date(at.getTime() - SELF_EMAIL_CHANGE_RATE_WINDOW_MS).toISOString();
  const sql = getSql();
  const rows = (await sql`
    SELECT COUNT(*)::int AS n
    FROM public.audit_events
    WHERE actor_user_id = ${id}::uuid
      AND entity_id = ${id}
      AND action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE}
      AND created_at >= ${since}::timestamptz
  `) as { n?: unknown }[];
  const n = rows && rows[0] ? Number(rows[0].n) : NaN;
  if (!isFinite(n) || n < 0) throw new Error("self-email count: invalid result");
  return n;
}

export type VerifySelfEmailPasswordResult =
  | { ok: true }
  | { ok: false; status: 401 | 429 | 503; error: string };

/**
 * Under the per-user lock: count failed re-auth, skip crypt() when already
 * over the cap, otherwise crypt() (same SQL as login) and insert a masked
 * failure row if the password is wrong.
 */
export async function verifySelfEmailPassword(opts: {
  userId: string;
  username: string;
  password: string;
  passwordHash: string;
  ipHash: string;
  now?: Date;
}): Promise<VerifySelfEmailPasswordResult> {
  const id = requireUuid(opts.userId);
  if (!id) return unavailable();
  const password = String(opts.password || "");
  const passwordHash = String(opts.passwordHash || "").trim();
  if (!password || !passwordHash) {
    return { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT };
  }
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const since = new Date(at.getTime() - SELF_EMAIL_REAUTH_WINDOW_MS).toISOString();
  const ipHash = String(opts.ipHash || "").trim();
  const username = String(opts.username || "").trim();
  const afterJson = JSON.stringify({ ipHash: ipHash || null });
  try {
    const sql = getSql();
    const rows = await runLocked(
      sql,
      id,
      sql`
        /* self_email_reauth_verify */
        WITH user_cnt AS (
          SELECT COUNT(*)::int AS n
          FROM public.audit_events
          WHERE actor_user_id = ${id}::uuid
            AND entity_id = ${id}
            AND action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED}
            AND created_at >= ${since}::timestamptz
        ),
        ip_cnt AS (
          SELECT CASE
            WHEN ${ipHash} = '' THEN 0
            ELSE (
              SELECT COUNT(*)::int
              FROM public.audit_events
              WHERE action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED}
                AND after_json->>'ipHash' = ${ipHash}
                AND created_at >= ${since}::timestamptz
            )
          END AS n
        ),
        limited AS (
          SELECT (
            (SELECT n FROM user_cnt) >= ${SELF_EMAIL_REAUTH_USER_MAX}
            OR (SELECT n FROM ip_cnt) >= ${SELF_EMAIL_REAUTH_IP_MAX}
          ) AS hit
        ),
        pw AS (
          SELECT CASE
            WHEN (SELECT hit FROM limited) THEN NULL
            ELSE (crypt(${password}, ${passwordHash}) = ${passwordHash})
          END AS ok
        ),
        ins AS (
          INSERT INTO public.audit_events (
            tenant_id,
            actor_user_id,
            actor_username,
            action,
            entity_type,
            entity_id,
            summary,
            before_json,
            after_json,
            ip,
            user_agent
          )
          SELECT
            NULL,
            ${id}::uuid,
            ${username},
            ${AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED},
            'user',
            ${id},
            'Profile email re-auth failed',
            NULL,
            ${afterJson}::jsonb,
            NULL,
            NULL
          FROM pw, limited
          WHERE (SELECT hit FROM limited) = false
            AND (SELECT ok FROM pw) IS FALSE
          RETURNING id
        )
        SELECT
          (SELECT n FROM user_cnt) AS user_n,
          (SELECT n FROM ip_cnt) AS ip_n,
          (SELECT hit FROM limited) AS limited,
          (SELECT ok FROM pw) AS pw_ok
        FROM (SELECT 1) AS _
        LEFT JOIN ins ON true
      `
    );
    const row = firstRow(rows);
    if (!row) return unavailable();
    if (sqlTrue(row.limited)) {
      return { ok: false, status: 429, error: SELF_EMAIL_REAUTH_RATE_LIMITED };
    }
    if (sqlTrue(row.pw_ok)) return { ok: true };
    return { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT };
  } catch {
    console.error("[profile-email] reauth guard failed");
    return unavailable();
  }
}

export type CommitSelfEmailChangeResult =
  | { ok: true }
  | { ok: false; status: 429 | 503; error: string };

/**
 * Under the per-user lock: count successful email changes, UPDATE the users
 * row only if under the cap (or the value did not change), and INSERT the
 * masked user.email_change audit row in the same transaction.
 */
export async function commitSelfEmailChange(opts: {
  userId: string;
  username: string;
  tenantId?: string | null;
  beforeEmail: unknown;
  nextEmail: string | null;
  now?: Date;
}): Promise<CommitSelfEmailChangeResult> {
  const id = requireUuid(opts.userId);
  if (!id) return unavailable();
  const snap = userEmailAuditPayload(opts.beforeEmail, opts.nextEmail);
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const since = new Date(at.getTime() - SELF_EMAIL_CHANGE_RATE_WINDOW_MS).toISOString();
  const username = String(opts.username || "").trim();
  const who = username || id;
  const summary = snap.cleared ? "Cleared email for " + who : "Updated email for " + who;
  const beforeJson = JSON.stringify(snap.before);
  const afterJson = JSON.stringify(snap.after);
  const tenantId = opts.tenantId && UUID_RE.test(String(opts.tenantId).trim()) ? String(opts.tenantId).trim() : null;
  const changed = snap.changed;
  try {
    const sql = getSql();
    const rows = await runLocked(
      sql,
      id,
      sql`
        /* self_email_change_commit */
        WITH params AS (
          SELECT ${opts.nextEmail} AS email
        ),
        cnt AS (
          SELECT COUNT(*)::int AS n
          FROM public.audit_events
          WHERE actor_user_id = ${id}::uuid
            AND entity_id = ${id}
            AND action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE}
            AND created_at >= ${since}::timestamptz
        ),
        upd AS (
          UPDATE public.users
          SET email = params.email
          FROM params, cnt
          WHERE public.users.id = ${id}::uuid
            AND (${changed} = false OR cnt.n < ${SELF_EMAIL_CHANGE_RATE_MAX})
          RETURNING public.users.id
        ),
        ins AS (
          INSERT INTO public.audit_events (
            tenant_id,
            actor_user_id,
            actor_username,
            action,
            entity_type,
            entity_id,
            summary,
            before_json,
            after_json,
            ip,
            user_agent
          )
          SELECT
            ${tenantId}::uuid,
            ${id}::uuid,
            ${username},
            ${AUDIT_ACTIONS.USER_EMAIL_CHANGE},
            'user',
            ${id},
            ${summary},
            ${beforeJson}::jsonb,
            ${afterJson}::jsonb,
            NULL,
            NULL
          FROM upd, cnt
          WHERE ${changed} = true
            AND cnt.n < ${SELF_EMAIL_CHANGE_RATE_MAX}
          RETURNING id
        )
        SELECT
          (SELECT n FROM cnt) AS n,
          (SELECT id FROM upd) AS updated_id
        FROM (SELECT 1) AS _
        LEFT JOIN ins ON true
      `
    );
    const row = firstRow(rows);
    if (!row) return unavailable();
    if (changed && !row.updated_id) {
      return { ok: false, status: 429, error: SELF_EMAIL_RATE_LIMITED };
    }
    if (!row.updated_id) return unavailable();
    return { ok: true };
  } catch {
    console.error("[profile-email] email-change commit failed");
    return unavailable();
  }
}
