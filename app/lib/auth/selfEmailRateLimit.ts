/**
 * Self-serve email-change guards. Persistence is public.audit_events only
 * (no new table or column).
 *
 * Attempts: 5 per 15 min per user, 20 per 15 min per client IP. Counted
 * actions are user.email_change and user.email_change_reauth_failed.
 * Successful changes: 3 user.email_change rows / 24h per user.
 *
 * Both caps return the same 429 copy so a 3/24h block does not reveal that
 * the password was right. Fail closed on counter errors (throw; the route
 * maps that through internalErrorResponse).
 *
 * Password check uses the shared login helper verifyPassword. Lockout is
 * pre-checked so crypt/compare do not run when already capped. The write is
 * one transaction: pg_advisory_xact_lock then re-check, then either insert
 * the failure row or UPDATE + audit. Flags go in as 0/1 integers with
 * explicit casts so Neon HTTP TEXT binds do not become `text = boolean`.
 *
 * IP is x-vercel-forwarded-for when present, else first hop of
 * x-forwarded-for, else empty. Stored as sha256 in after_json.ipHash, never
 * raw.
 */

import { createHash } from "node:crypto";
import { AUDIT_ACTIONS } from "../audit/actions";
import { getSql } from "../db";
import { verifyPassword } from "./passwords";
import {
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_RATE_LIMITED,
  userEmailAuditPayload,
} from "./userEmail";

export { SELF_EMAIL_RATE_LIMITED };

export const SELF_EMAIL_CHANGE_RATE_MAX = 3;
export const SELF_EMAIL_CHANGE_RATE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const SELF_EMAIL_ATTEMPT_USER_MAX = 5;
export const SELF_EMAIL_ATTEMPT_IP_MAX = 20;
export const SELF_EMAIL_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
/** Two-key advisory lock namespace; do not collide with Ask-send 872011. */
export const SELF_EMAIL_LOCK_NS = 872012;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ATTEMPT_ACTIONS = [AUDIT_ACTIONS.USER_EMAIL_CHANGE, AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED] as const;

export function selfEmailAttemptLimited(userN: number, ipN: number): boolean {
  return userN >= SELF_EMAIL_ATTEMPT_USER_MAX || ipN >= SELF_EMAIL_ATTEMPT_IP_MAX;
}

export function selfEmailChangeLimited(changeN: number, changed: boolean): boolean {
  return !!changed && changeN >= SELF_EMAIL_CHANGE_RATE_MAX;
}

export function trustedClientIp(request: Request): string {
  const vercel = String(request.headers.get("x-vercel-forwarded-for") || "").trim();
  if (vercel) return vercel.split(",")[0].trim();
  const forwarded = String(request.headers.get("x-forwarded-for") || "").trim();
  if (forwarded) return forwarded.split(",")[0].trim();
  return "";
}

export function hashClientIp(ip: string): string {
  const text = String(ip || "").trim();
  if (!text) return "";
  return createHash("sha256").update("self-email-reauth:" + text, "utf8").digest("hex");
}

export type SelfEmailGuardFail = {
  ok: false;
  status: 401 | 429;
  error: string;
};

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

function firstRow(rows: unknown): Record<string, unknown> | null {
  if (!Array.isArray(rows) || !rows[0] || typeof rows[0] !== "object") return null;
  return rows[0] as Record<string, unknown>;
}

function flagHit(value: unknown): boolean {
  if (value === true || value === "t" || value === "true" || value === "T") return true;
  const n = Number(value);
  return Number.isFinite(n) && n >= 1;
}

async function precheckAttemptLockout(opts: {
  userId: string;
  ipHash: string;
  now?: Date;
}): Promise<{ limited: boolean }> {
  const id = requireUuid(opts.userId);
  if (!id) throw new Error("self-email precheck: user id required");
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const since = new Date(at.getTime() - SELF_EMAIL_ATTEMPT_WINDOW_MS).toISOString();
  const ipHash = String(opts.ipHash || "").trim();
  const sql = getSql();
  const rows = await sql`
    /* self_email_attempt_precheck */
    SELECT
      (
        SELECT COUNT(*)::int
        FROM public.audit_events
        WHERE actor_user_id = ${id}::uuid
          AND entity_id = ${id}::text
          AND action IN (${ATTEMPT_ACTIONS[0]}::text, ${ATTEMPT_ACTIONS[1]}::text)
          AND created_at >= ${since}::timestamptz
      ) AS user_n,
      (
        SELECT CASE
          WHEN ${ipHash}::text = '' THEN 0
          ELSE (
            SELECT COUNT(*)::int
            FROM public.audit_events
            WHERE action IN (${ATTEMPT_ACTIONS[0]}::text, ${ATTEMPT_ACTIONS[1]}::text)
              AND after_json->>'ipHash' = ${ipHash}::text
              AND created_at >= ${since}::timestamptz
          )
        END
      ) AS ip_n
  `;
  const row = firstRow(rows);
  if (!row) throw new Error("self-email precheck: invalid result");
  const userN = Number(row.user_n);
  const ipN = Number(row.ip_n);
  if (!isFinite(userN) || userN < 0 || !isFinite(ipN) || ipN < 0) {
    throw new Error("self-email precheck: invalid result");
  }
  return { limited: selfEmailAttemptLimited(userN, ipN) };
}

export type SaveSelfEmailChangeResult = { ok: true } | SelfEmailGuardFail;

/**
 * (i) pre-check lockout without crypt/compare
 * (ii) verifyPassword — login's crypt then bcrypt.compare
 * (iii) one locked transaction that re-checks lockout and the 3/24h cap,
 * then inserts a failure row or UPDATE + audits. Password is never passed
 * into the write transaction; only a 0/1 integer is.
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
  if (!id) throw new Error("self-email save: user id required");
  const password = String(opts.password || "");
  const passwordHash = String(opts.passwordHash || "").trim();
  if (!password || !passwordHash) {
    return { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT };
  }

  const pre = await precheckAttemptLockout({
    userId: id,
    ipHash: opts.ipHash,
    now: opts.now,
  });
  if (pre.limited) return limited();

  const passwordOk = await verifyPassword(password, passwordHash);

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
  if (!id) throw new Error("self-email commit: user id required");
  const snap = userEmailAuditPayload(opts.beforeEmail, opts.nextEmail);
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const attemptSince = new Date(at.getTime() - SELF_EMAIL_ATTEMPT_WINDOW_MS).toISOString();
  const changeSince = new Date(at.getTime() - SELF_EMAIL_CHANGE_RATE_WINDOW_MS).toISOString();
  const username = String(opts.username || "").trim();
  const who = username || id;
  const summary = snap.cleared ? "Cleared email for " + who : "Updated email for " + who;
  const ipHash = String(opts.ipHash || "").trim();
  const beforeJson = JSON.stringify(snap.before);
  const afterJson = JSON.stringify(Object.assign({}, snap.after, { ipHash: ipHash || null }));
  const failAfterJson = JSON.stringify({ ipHash: ipHash || null });
  const tenantId = opts.tenantId && UUID_RE.test(String(opts.tenantId).trim()) ? String(opts.tenantId).trim() : null;
  const changedInt = snap.changed ? 1 : 0;
  const passwordOkInt = opts.passwordOk ? 1 : 0;
  const sql = getSql();
  requireTxn(sql);
  const results = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(${SELF_EMAIL_LOCK_NS}::int, hashtext(${id}::text))`,
    sql`
      /* self_email_change_commit */
      WITH counts AS (
        SELECT
          (
            SELECT COUNT(*)::int
            FROM public.audit_events
            WHERE actor_user_id = ${id}::uuid
              AND entity_id = ${id}::text
              AND action IN (${ATTEMPT_ACTIONS[0]}::text, ${ATTEMPT_ACTIONS[1]}::text)
              AND created_at >= ${attemptSince}::timestamptz
          ) AS user_n,
          (
            SELECT CASE
              WHEN ${ipHash}::text = '' THEN 0
              ELSE (
                SELECT COUNT(*)::int
                FROM public.audit_events
                WHERE action IN (${ATTEMPT_ACTIONS[0]}::text, ${ATTEMPT_ACTIONS[1]}::text)
                  AND after_json->>'ipHash' = ${ipHash}::text
                  AND created_at >= ${attemptSince}::timestamptz
              )
            END
          ) AS ip_n,
          (
            SELECT COUNT(*)::int
            FROM public.audit_events
            WHERE actor_user_id = ${id}::uuid
              AND entity_id = ${id}::text
              AND action = ${ATTEMPT_ACTIONS[0]}::text
              AND created_at >= ${changeSince}::timestamptz
          ) AS change_n
      ),
      flags AS (
        SELECT
          CASE WHEN user_n >= ${SELF_EMAIL_ATTEMPT_USER_MAX}::int OR ip_n >= ${SELF_EMAIL_ATTEMPT_IP_MAX}::int THEN 1 ELSE 0 END AS attempt_hit,
          CASE WHEN ${changedInt}::int = 1 AND change_n >= ${SELF_EMAIL_CHANGE_RATE_MAX}::int THEN 1 ELSE 0 END AS change_hit
        FROM counts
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
          ${ATTEMPT_ACTIONS[1]}::text,
          'user',
          ${id}::text,
          'Profile email re-auth failed',
          NULL,
          ${failAfterJson}::jsonb,
          NULL,
          NULL
        FROM flags
        WHERE ${passwordOkInt}::int = 0
          AND attempt_hit = 0
        RETURNING id
      ),
      upd AS (
        UPDATE public.users
        SET email = ${opts.nextEmail}::text
        FROM flags
        WHERE public.users.id = ${id}::uuid
          AND ${passwordOkInt}::int = 1
          AND flags.attempt_hit = 0
          AND flags.change_hit = 0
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
          ${ATTEMPT_ACTIONS[0]}::text,
          'user',
          ${id}::text,
          ${summary}::text,
          ${beforeJson}::jsonb,
          ${afterJson}::jsonb,
          NULL,
          NULL
        FROM upd
        WHERE ${changedInt}::int = 1
        RETURNING id
      )
      SELECT
        (SELECT user_n FROM counts) AS user_n,
        (SELECT ip_n FROM counts) AS ip_n,
        (SELECT change_n FROM counts) AS change_n,
        (SELECT attempt_hit FROM flags) AS attempt_hit,
        (SELECT change_hit FROM flags) AS change_hit,
        (SELECT id FROM upd) AS updated_id,
        (SELECT id FROM fail_ins) AS fail_id
      FROM (SELECT 1) AS _
      LEFT JOIN change_ins ON true
    `,
  ]);
  const rows = Array.isArray(results) ? results[1] : results;
  const row = firstRow(rows);
  if (!row) throw new Error("self-email commit: invalid result");
  if (flagHit(row.attempt_hit) || flagHit(row.change_hit)) return limited();
  if (row.fail_id) {
    return { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT };
  }
  if (row.updated_id) return { ok: true };
  throw new Error("self-email commit: no update");
}
