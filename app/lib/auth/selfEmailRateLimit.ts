/**
 * Self-serve email-change guards. Persistence is public.audit_events only
 * (no new table or column; warehouse tables are not modified).
 *
 * Email changes: 3 successful user.email_change rows / 24h per user.
 * Failed re-auth: 5 user.email_change_reauth_failed / 15 min per user, and
 * 20 / 15 min per client IP. Per-user failures count only when newer than
 * that user's last user.email_change or user.email_change_reauth_ok (rows
 * are never deleted; a 200 save inserts reauth_ok and resets the counter).
 * A correct password blocked by the 3/24h cap does not insert a failure
 * and does not reset.
 *
 * IP is x-vercel-forwarded-for when present, else the first hop of
 * x-forwarded-for (Vercel sets that list; later hops and x-real-ip are
 * ignored), else request.ip. Stored as sha256 in after_json.ipHash, never
 * raw.
 *
 * Password check uses the shared login helper verifyPassword (SQL crypt()
 * then bcrypt.compare for $2b$/$2y$). Lockout is pre-checked so crypt and
 * compare do not run when already capped. The write is one transaction:
 * pg_advisory_xact_lock then re-check lockout and the 3/24h cap, then
 * either insert the failure row or UPDATE + audit. Fail closed on errors.
 * Both caps return the same 429 copy so a 3/24h block does not reveal that
 * the password was right.
 */

import { createHash } from "node:crypto";
import { AUDIT_ACTIONS } from "../audit/actions";
import { getSql } from "../db";
import { verifyPassword } from "./passwords";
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

const SUCCESS_ACTIONS = [
  AUDIT_ACTIONS.USER_EMAIL_CHANGE,
  AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK,
] as const;

function sqlTrue(value: unknown) {
  return value === true || value === "t" || value === "true" || value === "T";
}

export function trustedClientIp(request: Request): string {
  const vercel = String(request.headers.get("x-vercel-forwarded-for") || "").trim();
  if (vercel) return vercel.split(",")[0].trim();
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
  status: 401 | 429 | 503;
  error: string;
};

function unavailable(): SelfEmailGuardFail {
  return { ok: false, status: 503, error: SELF_EMAIL_SAVE_UNAVAILABLE };
}

function limited(): SelfEmailGuardFail {
  return { ok: false, status: 429, error: SELF_EMAIL_RATE_LIMITED };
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
    sql`SELECT pg_advisory_xact_lock(${SELF_EMAIL_LOCK_NS}::int, hashtext(${userId}::text))`,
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
      AND entity_id = ${id}::text
      AND action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE}::text
      AND created_at >= ${since}::timestamptz
  `) as { n?: unknown }[];
  const n = rows && rows[0] ? Number(rows[0].n) : NaN;
  if (!isFinite(n) || n < 0) throw new Error("self-email count: invalid result");
  return n;
}

async function precheckReauthLockout(opts: {
  userId: string;
  ipHash: string;
  now?: Date;
}): Promise<{ limited: boolean }> {
  const id = requireUuid(opts.userId);
  if (!id) throw new Error("self-email reauth: user id required");
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const since = new Date(at.getTime() - SELF_EMAIL_REAUTH_WINDOW_MS).toISOString();
  const ipHash = String(opts.ipHash || "").trim();
  const sql = getSql();
  const rows = await sql`
    /* self_email_reauth_precheck */
    WITH last_ok AS (
      SELECT MAX(created_at) AS t
      FROM public.audit_events
      WHERE actor_user_id = ${id}::uuid
        AND entity_id = ${id}::text
        AND action IN (${SUCCESS_ACTIONS[0]}::text, ${SUCCESS_ACTIONS[1]}::text)
    ),
    user_cnt AS (
      SELECT COUNT(*)::int AS n
      FROM public.audit_events
      WHERE actor_user_id = ${id}::uuid
        AND entity_id = ${id}::text
        AND action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED}::text
        AND created_at >= ${since}::timestamptz
        AND created_at > COALESCE((SELECT t FROM last_ok), '-infinity'::timestamptz)
    ),
    ip_cnt AS (
      SELECT CASE
        WHEN ${ipHash}::text = '' THEN 0
        ELSE (
          SELECT COUNT(*)::int
          FROM public.audit_events
          WHERE action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED}::text
            AND after_json->>'ipHash' = ${ipHash}::text
            AND created_at >= ${since}::timestamptz
        )
      END AS n
    )
    SELECT
      (SELECT n FROM user_cnt) AS user_n,
      (SELECT n FROM ip_cnt) AS ip_n,
      (
        (SELECT n FROM user_cnt) >= ${SELF_EMAIL_REAUTH_USER_MAX}::int
        OR (SELECT n FROM ip_cnt) >= ${SELF_EMAIL_REAUTH_IP_MAX}::int
      ) AS limited
  `;
  const row = firstRow(rows);
  if (!row) throw new Error("self-email reauth: invalid result");
  const userN = Number(row.user_n);
  const ipN = Number(row.ip_n);
  if (!isFinite(userN) || userN < 0 || !isFinite(ipN) || ipN < 0) {
    throw new Error("self-email reauth: invalid result");
  }
  return { limited: sqlTrue(row.limited) };
}

export type SaveSelfEmailChangeResult = { ok: true } | SelfEmailGuardFail;

/**
 * (i) pre-check lockout without crypt/compare
 * (ii) verifyPassword — login's crypt then bcrypt.compare
 * (iii) one locked transaction that re-checks lockout and the 3/24h cap,
 * then inserts a failure row or UPDATE + audits. Password is never passed
 * into the write transaction; only the boolean result is.
 */
export async function saveSelfEmailChange(opts: {
  userId: string;
  username: string;
  tenantId?: string | null;
  password: string;
  passwordHash: string;
  beforeEmail: unknown;
  nextEmail: string | null;
  ipHash: string;
  now?: Date;
}): Promise<SaveSelfEmailChangeResult> {
  const id = requireUuid(opts.userId);
  if (!id) return unavailable();
  const password = String(opts.password || "");
  const passwordHash = String(opts.passwordHash || "").trim();
  if (!password || !passwordHash) {
    return { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT };
  }

  try {
    const pre = await precheckReauthLockout({
      userId: id,
      ipHash: opts.ipHash,
      now: opts.now,
    });
    if (pre.limited) return limited();
  } catch {
    console.error("[profile-email] reauth precheck failed");
    return unavailable();
  }

  let passwordOk = false;
  try {
    passwordOk = await verifyPassword(password, passwordHash);
  } catch {
    console.error("[profile-email] password verify failed");
    return unavailable();
  }

  return commitSelfEmailChange({
    userId: id,
    username: opts.username,
    tenantId: opts.tenantId,
    beforeEmail: opts.beforeEmail,
    nextEmail: opts.nextEmail,
    ipHash: opts.ipHash,
    passwordOk: passwordOk,
    now: opts.now,
  });
}

export async function commitSelfEmailChange(opts: {
  userId: string;
  username: string;
  tenantId?: string | null;
  beforeEmail: unknown;
  nextEmail: string | null;
  ipHash: string;
  passwordOk: boolean;
  now?: Date;
}): Promise<SaveSelfEmailChangeResult> {
  const id = requireUuid(opts.userId);
  if (!id) return unavailable();
  const snap = userEmailAuditPayload(opts.beforeEmail, opts.nextEmail);
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const reauthSince = new Date(at.getTime() - SELF_EMAIL_REAUTH_WINDOW_MS).toISOString();
  const changeSince = new Date(at.getTime() - SELF_EMAIL_CHANGE_RATE_WINDOW_MS).toISOString();
  const username = String(opts.username || "").trim();
  const who = username || id;
  const summary = snap.cleared ? "Cleared email for " + who : "Updated email for " + who;
  const beforeJson = JSON.stringify(snap.before);
  const afterJson = JSON.stringify(snap.after);
  const ipHash = String(opts.ipHash || "").trim();
  const failAfterJson = JSON.stringify({ ipHash: ipHash || null });
  const tenantId = opts.tenantId && UUID_RE.test(String(opts.tenantId).trim()) ? String(opts.tenantId).trim() : null;
  const changed = snap.changed;
  const passwordOk = !!opts.passwordOk;
  try {
    const sql = getSql();
    const rows = await runLocked(
      sql,
      id,
      sql`
        /* self_email_change_commit */
        WITH pw AS (
          SELECT ${passwordOk}::boolean AS ok
        ),
        params AS (
          SELECT ${opts.nextEmail}::text AS email
        ),
        last_ok AS (
          SELECT MAX(created_at) AS t
          FROM public.audit_events
          WHERE actor_user_id = ${id}::uuid
            AND entity_id = ${id}::text
            AND action IN (${SUCCESS_ACTIONS[0]}::text, ${SUCCESS_ACTIONS[1]}::text)
        ),
        user_cnt AS (
          SELECT COUNT(*)::int AS n
          FROM public.audit_events
          WHERE actor_user_id = ${id}::uuid
            AND entity_id = ${id}::text
            AND action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED}::text
            AND created_at >= ${reauthSince}::timestamptz
            AND created_at > COALESCE((SELECT t FROM last_ok), '-infinity'::timestamptz)
        ),
        ip_cnt AS (
          SELECT CASE
            WHEN ${ipHash}::text = '' THEN 0
            ELSE (
              SELECT COUNT(*)::int
              FROM public.audit_events
              WHERE action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED}::text
                AND after_json->>'ipHash' = ${ipHash}::text
                AND created_at >= ${reauthSince}::timestamptz
            )
          END AS n
        ),
        change_cnt AS (
          SELECT COUNT(*)::int AS n
          FROM public.audit_events
          WHERE actor_user_id = ${id}::uuid
            AND entity_id = ${id}::text
            AND action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE}::text
            AND created_at >= ${changeSince}::timestamptz
        ),
        gates AS (
          SELECT
            (
              (SELECT n FROM user_cnt) >= ${SELF_EMAIL_REAUTH_USER_MAX}::int
              OR (SELECT n FROM ip_cnt) >= ${SELF_EMAIL_REAUTH_IP_MAX}::int
            ) AS reauth_hit,
            (
              ${changed}::boolean = true
              AND (SELECT n FROM change_cnt) >= ${SELF_EMAIL_CHANGE_RATE_MAX}::int
            ) AS change_hit
        ),
        fail_ins AS (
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
            ${username}::text,
            ${AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED}::text,
            'user',
            ${id}::text,
            'Profile email re-auth failed',
            NULL,
            ${failAfterJson}::jsonb,
            NULL,
            NULL
          FROM pw, gates
          WHERE (SELECT ok FROM pw) = false
            AND (SELECT reauth_hit FROM gates) = false
          RETURNING id
        ),
        upd AS (
          UPDATE public.users
          SET email = params.email
          FROM params, pw, gates
          WHERE public.users.id = ${id}::uuid
            AND (SELECT ok FROM pw) = true
            AND (SELECT reauth_hit FROM gates) = false
            AND (SELECT change_hit FROM gates) = false
          RETURNING public.users.id
        ),
        change_ins AS (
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
            ${username}::text,
            ${AUDIT_ACTIONS.USER_EMAIL_CHANGE}::text,
            'user',
            ${id}::text,
            ${summary}::text,
            ${beforeJson}::jsonb,
            ${afterJson}::jsonb,
            NULL,
            NULL
          FROM upd
          WHERE ${changed}::boolean = true
          RETURNING id
        ),
        ok_ins AS (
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
            ${username}::text,
            ${AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_OK}::text,
            'user',
            ${id}::text,
            'Profile email re-auth succeeded',
            NULL,
            NULL,
            NULL,
            NULL
          FROM upd
          RETURNING id
        )
        SELECT
          (SELECT n FROM user_cnt) AS user_n,
          (SELECT n FROM ip_cnt) AS ip_n,
          (SELECT n FROM change_cnt) AS change_n,
          (SELECT reauth_hit FROM gates) AS reauth_hit,
          (SELECT change_hit FROM gates) AS change_hit,
          (SELECT ok FROM pw) AS pw_ok,
          (SELECT id FROM upd) AS updated_id,
          (SELECT id FROM fail_ins) AS fail_id
        FROM (SELECT 1) AS _
        LEFT JOIN change_ins ON true
        LEFT JOIN ok_ins ON true
      `
    );
    const row = firstRow(rows);
    if (!row) return unavailable();
    if (sqlTrue(row.reauth_hit) || sqlTrue(row.change_hit)) return limited();
    if (row.fail_id) {
      return { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT };
    }
    if (row.updated_id) return { ok: true };
    return unavailable();
  } catch {
    console.error("[profile-email] email-change commit failed");
    return unavailable();
  }
}
