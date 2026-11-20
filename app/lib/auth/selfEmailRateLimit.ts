/**
 * Self-serve email-change guards. Persistence is public.audit_events only
 * (no new table or column).
 *
 * Attempts: 5 per 15 min per user, 20 per 15 min per client IP. Counted
 * actions are user.email_change, user.email_change_pending, and
 * user.email_change_reauth_failed. Successful applied changes: 3
 * user.email_change rows / 24h per user. A new address is pending until
 * the confirm link is used; clear and same-address writes still apply.
 *
 * Both caps return the same 429 copy so a 3/24h block does not reveal that
 * the password was right. Fail closed on counter errors (throw; the route
 * maps that through internalErrorResponse).
 *
 * Password check uses verifyPassword. $2b$/$2y$ are bcrypt.compare in Node
 * (Postgres crypt() cannot verify them). $2a$ uses SQL crypt(), with
 * bcrypt.compare only if crypt() throws. A completed false compare or
 * crypt() false is a counted 401; AUTH_CRYPT / other throws are outages
 * (500, not counted). Lockout is pre-checked so crypt/compare do not run
 * when already capped. The write is one transaction: user advisory lock,
 * then address advisory lock (when claiming a non-null address), then
 * SELECT ... FOR UPDATE (email + active), then re-check lockout and
 * either insert the failure row or UPDATE + audit. A case/whitespace
 * collision with another user is a counted 409 (same attempt bucket),
 * not an UPDATE, and only runs when the normalized address changes.
 * Failed collision rows store after_json.reason = "collision". Flags go
 * in as 0/1 integers with explicit casts so Neon HTTP TEXT binds do not
 * become `text = boolean`. Inactive users are 403 and are not counted.
 *
 * IP is x-vercel-forwarded-for when present, else first hop of
 * x-forwarded-for, else empty. Stored as sha256 in after_json.ipHash, never
 * raw.
 */

import { createHash } from "node:crypto";
import { AUDIT_ACTIONS } from "../audit/actions";
import { getSql } from "../db";
import { verifyPassword } from "./passwords";
import { hashEmailConfirmToken, issueEmailConfirmToken, parseEmailConfirmToken } from "./userEmailConfirm";
import { clearEmailSessionKeepCache, revokedAtSecFromDate, sessionSidFromUnknown } from "./sessionEpoch";
import {
  SELF_EMAIL_CONFIRM_INVALID,
  SELF_EMAIL_CONFIRM_UNAVAILABLE,
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_RATE_LIMITED,
  USER_EMAIL_IN_USE,
  USER_EMAIL_LOCK_NS,
  maskUserEmail,
  storedUserEmail,
} from "./userEmail";

export { SELF_EMAIL_RATE_LIMITED };

export const SELF_EMAIL_CHANGE_RATE_MAX = 3;
export const SELF_EMAIL_CHANGE_RATE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const SELF_EMAIL_ATTEMPT_USER_MAX = 5;
export const SELF_EMAIL_ATTEMPT_IP_MAX = 20;
export const SELF_EMAIL_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
/** Two-key advisory lock namespace; do not collide with Ask-send 872011. */
export const SELF_EMAIL_LOCK_NS = USER_EMAIL_LOCK_NS;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ATTEMPT_ACTIONS = [
  AUDIT_ACTIONS.USER_EMAIL_CHANGE,
  AUDIT_ACTIONS.USER_EMAIL_CHANGE_REAUTH_FAILED,
  AUDIT_ACTIONS.USER_EMAIL_CHANGE_PENDING,
] as const;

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
  status: 401 | 403 | 409 | 429 | 503;
  error: string;
};

function emailInUse(): SelfEmailGuardFail {
  return { ok: false, status: 409, error: USER_EMAIL_IN_USE };
}

function forbidden(): SelfEmailGuardFail {
  return { ok: false, status: 403, error: "Forbidden" };
}

function limited(): SelfEmailGuardFail {
  return { ok: false, status: 429, error: SELF_EMAIL_RATE_LIMITED };
}

function confirmUnavailable(): SelfEmailGuardFail {
  return { ok: false, status: 503, error: SELF_EMAIL_CONFIRM_UNAVAILABLE };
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
          AND action IN (${ATTEMPT_ACTIONS[0]}::text, ${ATTEMPT_ACTIONS[1]}::text, ${ATTEMPT_ACTIONS[2]}::text)
          AND created_at >= ${since}::timestamptz
      ) AS user_n,
      (
        SELECT CASE
          WHEN ${ipHash}::text = '' THEN 0
          ELSE (
            SELECT COUNT(*)::int
            FROM public.audit_events
            WHERE action IN (${ATTEMPT_ACTIONS[0]}::text, ${ATTEMPT_ACTIONS[1]}::text, ${ATTEMPT_ACTIONS[2]}::text)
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

export type SaveSelfEmailChangeOk = {
  ok: true;
  beforeEmail: string | null;
  changed: boolean;
  pending?: boolean;
  confirmToken?: string;
};

export type SaveSelfEmailChangeResult = SaveSelfEmailChangeOk | SelfEmailGuardFail;

/**
 * (i) pre-check lockout without crypt/compare
 * (ii) verifyPassword — $2b$/$2y$ via bcrypt.compare; $2a$ via crypt()
 * (bcrypt.compare if crypt() throws); other hashes via crypt()
 * (iii) one transaction: user lock, then address lock, then SELECT the
 * row FOR UPDATE, re-check lockout / 3/24h cap, and lower(trim(email))
 * against other users only when the address changes, then insert a
 * failure row or UPDATE + audits. Password is never passed into the
 * write transaction; only a 0/1 integer is. AUTH_CRYPT and other verify
 * throws propagate (500, not counted).
 */
export async function saveSelfEmailChange(opts: {
  userId: string;
  username: string;
  tenantId?: string | null;
  password: string;
  passwordHash: string;
  active?: boolean;
  nextEmail: string | null;
  ipHash: string;
  keepSid?: string | null;
  now?: Date;
}): Promise<SaveSelfEmailChangeResult> {
  const id = requireUuid(opts.userId);
  if (!id) throw new Error("self-email save: user id required");
  const password = String(opts.password || "");
  const passwordHash = String(opts.passwordHash || "").trim();
  if (!password || !passwordHash) {
    return { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT };
  }
  if (opts.active === false) return forbidden();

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
    nextEmail: opts.nextEmail,
    ipHash: opts.ipHash,
    passwordOk: passwordOk,
    keepSid: opts.keepSid,
    now: opts.now,
  });
}

export async function commitSelfEmailChange(opts: {
  userId: string;
  username: string;
  tenantId?: string | null;
  nextEmail: string | null;
  ipHash: string;
  passwordOk: boolean;
  keepSid?: string | null;
  now?: Date;
  confirmTokenHash?: string;
  confirmExpMs?: number;
}): Promise<SaveSelfEmailChangeResult> {
  const id = requireUuid(opts.userId);
  if (!id) throw new Error("self-email commit: user id required");
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const attemptSince = new Date(at.getTime() - SELF_EMAIL_ATTEMPT_WINDOW_MS).toISOString();
  const changeSince = new Date(at.getTime() - SELF_EMAIL_CHANGE_RATE_WINDOW_MS).toISOString();
  const username = String(opts.username || "").trim();
  const who = username || id;
  const clearedSummary = "Cleared email for " + who;
  const updatedSummary = "Updated email for " + who;
  const pendingSummary = "Requested email confirmation for " + who;
  const ipHash = String(opts.ipHash || "").trim();
  const nextEmail = storedUserEmail(opts.nextEmail);
  const afterHasInt = nextEmail ? 1 : 0;
  const afterMasked = maskUserEmail(nextEmail);
  const failAfterJson = JSON.stringify({ ipHash: ipHash || null });
  const tenantId = opts.tenantId && UUID_RE.test(String(opts.tenantId).trim()) ? String(opts.tenantId).trim() : null;
  const passwordOkInt = opts.passwordOk ? 1 : 0;
  const keepSid = sessionSidFromUnknown(opts.keepSid);
  const revokedAtSec = revokedAtSecFromDate(at);
  const issued =
    nextEmail && !opts.confirmTokenHash
      ? issueEmailConfirmToken({ userId: id, email: nextEmail, now: at })
      : null;
  const tokenHash = String(opts.confirmTokenHash || (issued && issued.tokenHash) || "").trim();
  const tokenExpMs = Number(opts.confirmExpMs || (issued && issued.expMs) || 0) || 0;
  const sql = getSql();
  requireTxn(sql);
  const queries = [
    sql`SELECT pg_advisory_xact_lock(${SELF_EMAIL_LOCK_NS}::int, hashtext(${id}::text))`,
  ];
  if (nextEmail) {
    queries.push(sql`SELECT pg_advisory_xact_lock(hashtext(('email:' || ${nextEmail}::text)))`);
  }
  queries.push(sql`
      /* self_email_change_commit */
      WITH locked AS MATERIALIZED (
        SELECT
          id,
          NULLIF(LOWER(BTRIM(COALESCE(email, ''))), '') AS before_email,
          CASE WHEN COALESCE(active, TRUE) THEN 1 ELSE 0 END AS active_ok
        FROM public.users
        WHERE id = ${id}::uuid
        FOR UPDATE
      ),
      taken AS (
        SELECT CASE
          WHEN ${nextEmail}::text IS NULL THEN 0
          WHEN (SELECT before_email FROM locked) IS NOT DISTINCT FROM ${nextEmail}::text THEN 0
          WHEN EXISTS (
            SELECT 1
            FROM public.users other
            WHERE other.id <> ${id}::uuid
              AND LOWER(BTRIM(other.email)) = ${nextEmail}::text
          ) THEN 1
          ELSE 0
        END AS collision_int
      ),
      counts AS (
        SELECT
          (
            SELECT COUNT(*)::int
            FROM public.audit_events
            WHERE actor_user_id = ${id}::uuid
              AND entity_id = ${id}::text
              AND action IN (${ATTEMPT_ACTIONS[0]}::text, ${ATTEMPT_ACTIONS[1]}::text, ${ATTEMPT_ACTIONS[2]}::text)
              AND created_at >= ${attemptSince}::timestamptz
          ) AS user_n,
          (
            SELECT CASE
              WHEN ${ipHash}::text = '' THEN 0
              ELSE (
                SELECT COUNT(*)::int
                FROM public.audit_events
                WHERE action IN (${ATTEMPT_ACTIONS[0]}::text, ${ATTEMPT_ACTIONS[1]}::text, ${ATTEMPT_ACTIONS[2]}::text)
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
          CASE
            WHEN (SELECT before_email FROM locked) IS DISTINCT FROM ${nextEmail}::text
             AND change_n >= ${SELF_EMAIL_CHANGE_RATE_MAX}::int THEN 1
            ELSE 0
          END AS change_hit,
          CASE WHEN (SELECT before_email FROM locked) IS DISTINCT FROM ${nextEmail}::text THEN 1 ELSE 0 END AS changed_int,
          CASE
            WHEN (SELECT before_email FROM locked) IS DISTINCT FROM ${nextEmail}::text
             AND ${afterHasInt}::int = 1 THEN 1
            ELSE 0
          END AS pending_int,
          (SELECT COUNT(*)::int FROM locked) AS locked_n,
          (SELECT before_email FROM locked) AS before_email,
          (SELECT active_ok FROM locked) AS active_ok,
          (SELECT collision_int FROM taken) AS collision_int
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
          CASE
            WHEN ${passwordOkInt}::int = 1 /* pw_ok */ AND collision_int = 1 THEN
              jsonb_build_object(
                'ipHash', NULLIF(${ipHash}::text, ''),
                'reason', 'collision'
              )
            ELSE ${failAfterJson}::jsonb
          END,
          NULL,
          NULL
        FROM flags
        WHERE attempt_hit = 0
          AND locked_n = 1
          AND active_ok = 1
          AND (
            ${passwordOkInt}::int = 0 /* pw_ok */
            OR (${passwordOkInt}::int = 1 /* pw_ok */ AND collision_int = 1)
          )
        RETURNING id
      ),
      upd AS (
        UPDATE public.users
        SET email = ${nextEmail}::text
        FROM flags
        WHERE public.users.id = ${id}::uuid
          AND ${passwordOkInt}::int = 1 /* pw_ok */
          AND flags.attempt_hit = 0
          AND flags.change_hit = 0
          AND flags.locked_n = 1
          AND flags.active_ok = 1
          AND flags.collision_int = 0
          AND flags.pending_int = 0
        RETURNING public.users.id
      ),
      pending_ins AS (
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
          ${ATTEMPT_ACTIONS[2]}::text,
          'user',
          ${id}::text,
          ${pendingSummary}::text,
          jsonb_build_object(
            'hasEmail', flags.before_email IS NOT NULL,
            'maskedEmail', CASE
              WHEN flags.before_email IS NULL THEN NULL
              WHEN STRPOS(flags.before_email, '@') <= 1 THEN NULL
              ELSE LEFT(SPLIT_PART(flags.before_email, '@', 1), 1) || '***@' || SPLIT_PART(flags.before_email, '@', 2)
            END
          ),
          jsonb_build_object(
            'hasEmail', TRUE,
            'maskedEmail', ${afterMasked}::text,
            'tokenHash', ${tokenHash}::text,
            'expMs', ${tokenExpMs}::bigint,
            'ipHash', NULLIF(${ipHash}::text, '')
          ),
          NULL,
          NULL
        FROM flags
        WHERE ${passwordOkInt}::int = 1 /* pw_ok */
          AND attempt_hit = 0
          AND change_hit = 0
          AND locked_n = 1
          AND active_ok = 1
          AND collision_int = 0
          AND pending_int = 1
          AND ${tokenHash}::text <> ''
        RETURNING id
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
          CASE WHEN flags.changed_int = 1 AND ${afterHasInt}::int = 0 THEN ${clearedSummary}::text ELSE ${updatedSummary}::text END,
          jsonb_build_object(
            'hasEmail', flags.before_email IS NOT NULL,
            'maskedEmail', CASE
              WHEN flags.before_email IS NULL THEN NULL
              WHEN STRPOS(flags.before_email, '@') <= 1 THEN NULL
              ELSE LEFT(SPLIT_PART(flags.before_email, '@', 1), 1) || '***@' || SPLIT_PART(flags.before_email, '@', 2)
            END
          ),
          jsonb_build_object(
            'hasEmail', ${afterHasInt}::int = 1,
            'maskedEmail', ${afterMasked}::text,
            'cleared', flags.changed_int = 1 AND ${afterHasInt}::int = 0,
            'changed', flags.changed_int = 1,
            'ipHash', NULLIF(${ipHash}::text, ''),
            'keepSid', NULLIF(${keepSid}::text, ''),
            'revokedAtSec', ${revokedAtSec}::int
          ),
          NULL,
          NULL
        FROM upd
        INNER JOIN flags ON TRUE
        WHERE flags.changed_int = 1
        RETURNING id
      )
      SELECT
        (SELECT user_n FROM counts) AS user_n,
        (SELECT ip_n FROM counts) AS ip_n,
        (SELECT change_n FROM counts) AS change_n,
        (SELECT attempt_hit FROM flags) AS attempt_hit,
        (SELECT change_hit FROM flags) AS change_hit,
        (SELECT changed_int FROM flags) AS changed_int,
        (SELECT pending_int FROM flags) AS pending_int,
        (SELECT locked_n FROM flags) AS locked_n,
        (SELECT before_email FROM flags) AS before_email,
        (SELECT active_ok FROM flags) AS active_ok,
        (SELECT collision_int FROM flags) AS collision_int,
        (SELECT id FROM upd) AS updated_id,
        (SELECT id FROM fail_ins) AS fail_id,
        (SELECT id FROM pending_ins) AS pending_id
      FROM (SELECT 1) AS _
      LEFT JOIN change_ins ON true
    `,
  );
  const results = await sql.transaction(queries);
  const rows = Array.isArray(results) ? results[results.length - 1] : results;
  const row = firstRow(rows);
  if (!row) throw new Error("self-email commit: invalid result");
  if (!flagHit(row.locked_n)) throw new Error("self-email commit: user not found");
  if (!flagHit(row.active_ok)) return forbidden();
  if (flagHit(row.attempt_hit) || flagHit(row.change_hit)) return limited();
  if (!opts.passwordOk) {
    if (row.fail_id) return { ok: false, status: 401, error: SELF_EMAIL_PASSWORD_INCORRECT };
    throw new Error("self-email commit: no fail row");
  }
  if (flagHit(row.collision_int)) return emailInUse();
  if (flagHit(row.pending_int)) {
    if (!row.pending_id || !issued) return confirmUnavailable();
    return {
      ok: true,
      beforeEmail: storedUserEmail(row.before_email),
      changed: false,
      pending: true,
      confirmToken: issued.token,
    };
  }
  if (row.updated_id) {
    const beforeEmail = storedUserEmail(row.before_email);
    const changed = beforeEmail !== nextEmail;
    if (changed) clearEmailSessionKeepCache(id);
    return {
      ok: true,
      beforeEmail: beforeEmail,
      changed: changed,
    };
  }
  throw new Error("self-email commit: no update");
}

export async function loadPendingSelfEmailMask(userId: string, now?: Date): Promise<string | null> {
  const id = requireUuid(userId);
  if (!id) return null;
  const at = now && !isNaN(now.getTime()) ? now : new Date();
  const sql = getSql();
  const rows = await sql`
    /* self_email_pending_mask */
    SELECT p.after_json->>'maskedEmail' AS masked
    FROM public.audit_events p
    WHERE p.actor_user_id = ${id}::uuid
      AND p.entity_id = ${id}::text
      AND p.action = ${ATTEMPT_ACTIONS[2]}::text
      AND COALESCE((p.after_json->>'expMs')::bigint, 0) >= ${at.getTime()}::bigint
      AND NOT EXISTS (
        SELECT 1
        FROM public.audit_events c
        WHERE c.actor_user_id = ${id}::uuid
          AND c.entity_id = ${id}::text
          AND c.action = ${ATTEMPT_ACTIONS[0]}::text
          AND c.after_json->>'tokenHash' IS NOT DISTINCT FROM p.after_json->>'tokenHash'
      )
    ORDER BY p.created_at DESC
    LIMIT 1
  `;
  const row = firstRow(rows);
  const masked = row && row.masked != null ? String(row.masked).trim() : "";
  return masked || null;
}

export async function confirmSelfEmailChange(opts: {
  userId: string;
  username: string;
  tenantId?: string | null;
  token: string;
  keepSid?: string | null;
  now?: Date;
}): Promise<SaveSelfEmailChangeResult> {
  const id = requireUuid(opts.userId);
  if (!id) throw new Error("self-email confirm: user id required");
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const claims = parseEmailConfirmToken(opts.token, at);
  if (!claims || claims.userId !== id) {
    return { ok: false, status: 401, error: SELF_EMAIL_CONFIRM_INVALID };
  }
  return commitSelfEmailConfirm({
    userId: id,
    username: opts.username,
    tenantId: opts.tenantId,
    nextEmail: claims.email,
    tokenHash: hashEmailConfirmToken(String(opts.token || "")),
    keepSid: opts.keepSid,
    now: at,
  });
}

export async function commitSelfEmailConfirm(opts: {
  userId: string;
  username: string;
  tenantId?: string | null;
  nextEmail: string;
  tokenHash: string;
  keepSid?: string | null;
  now?: Date;
}): Promise<SaveSelfEmailChangeResult> {
  const id = requireUuid(opts.userId);
  if (!id) throw new Error("self-email confirm: user id required");
  const nextEmail = storedUserEmail(opts.nextEmail);
  const tokenHash = String(opts.tokenHash || "").trim();
  if (!nextEmail || !tokenHash) {
    return { ok: false, status: 401, error: SELF_EMAIL_CONFIRM_INVALID };
  }
  const at = opts.now && !isNaN(opts.now.getTime()) ? opts.now : new Date();
  const changeSince = new Date(at.getTime() - SELF_EMAIL_CHANGE_RATE_WINDOW_MS).toISOString();
  const username = String(opts.username || "").trim();
  const who = username || id;
  const updatedSummary = "Updated email for " + who;
  const tenantId = opts.tenantId && UUID_RE.test(String(opts.tenantId).trim()) ? String(opts.tenantId).trim() : null;
  const afterMasked = maskUserEmail(nextEmail);
  const keepSid = sessionSidFromUnknown(opts.keepSid);
  const revokedAtSec = revokedAtSecFromDate(at);
  const nowMs = at.getTime();
  const sql = getSql();
  requireTxn(sql);
  const queries = [
    sql`SELECT pg_advisory_xact_lock(${SELF_EMAIL_LOCK_NS}::int, hashtext(${id}::text))`,
    sql`SELECT pg_advisory_xact_lock(hashtext(('email:' || ${nextEmail}::text)))`,
    sql`
      /* self_email_confirm_commit */
      WITH locked AS MATERIALIZED (
        SELECT
          id,
          NULLIF(LOWER(BTRIM(COALESCE(email, ''))), '') AS before_email,
          CASE WHEN COALESCE(active, TRUE) THEN 1 ELSE 0 END AS active_ok
        FROM public.users
        WHERE id = ${id}::uuid
        FOR UPDATE
      ),
      pending AS (
        SELECT p.id
        FROM public.audit_events p
        WHERE p.actor_user_id = ${id}::uuid
          AND p.entity_id = ${id}::text
          AND p.action = ${ATTEMPT_ACTIONS[2]}::text
          AND p.after_json->>'tokenHash' = ${tokenHash}::text
          AND COALESCE((p.after_json->>'expMs')::bigint, 0) >= ${nowMs}::bigint
          AND NOT EXISTS (
            SELECT 1
            FROM public.audit_events c
            WHERE c.actor_user_id = ${id}::uuid
              AND c.entity_id = ${id}::text
              AND c.action = ${ATTEMPT_ACTIONS[0]}::text
              AND c.after_json->>'tokenHash' IS NOT DISTINCT FROM ${tokenHash}::text
          )
          AND p.created_at = (
            SELECT MAX(latest.created_at)
            FROM public.audit_events latest
            WHERE latest.actor_user_id = ${id}::uuid
              AND latest.entity_id = ${id}::text
              AND latest.action = ${ATTEMPT_ACTIONS[2]}::text
              AND COALESCE((latest.after_json->>'expMs')::bigint, 0) >= ${nowMs}::bigint
              AND NOT EXISTS (
                SELECT 1
                FROM public.audit_events used
                WHERE used.actor_user_id = ${id}::uuid
                  AND used.entity_id = ${id}::text
                  AND used.action = ${ATTEMPT_ACTIONS[0]}::text
                  AND used.after_json->>'tokenHash' IS NOT DISTINCT FROM latest.after_json->>'tokenHash'
              )
          )
        ORDER BY p.created_at DESC
        LIMIT 1
      ),
      taken AS (
        SELECT CASE
          WHEN (SELECT before_email FROM locked) IS NOT DISTINCT FROM ${nextEmail}::text THEN 0
          WHEN EXISTS (
            SELECT 1
            FROM public.users other
            WHERE other.id <> ${id}::uuid
              AND LOWER(BTRIM(other.email)) = ${nextEmail}::text
          ) THEN 1
          ELSE 0
        END AS collision_int
      ),
      counts AS (
        SELECT
          (
            SELECT COUNT(*)::int
            FROM public.audit_events
            WHERE actor_user_id = ${id}::uuid
              AND entity_id = ${id}::text
              AND action = ${ATTEMPT_ACTIONS[0]}::text
              AND created_at >= ${changeSince}::timestamptz
          ) AS change_n,
          (SELECT COUNT(*)::int FROM pending) AS pending_n
      ),
      flags AS (
        SELECT
          CASE
            WHEN (SELECT before_email FROM locked) IS DISTINCT FROM ${nextEmail}::text
             AND change_n >= ${SELF_EMAIL_CHANGE_RATE_MAX}::int THEN 1
            ELSE 0
          END AS change_hit,
          CASE WHEN (SELECT before_email FROM locked) IS DISTINCT FROM ${nextEmail}::text THEN 1 ELSE 0 END AS changed_int,
          CASE WHEN pending_n >= 1 THEN 1 ELSE 0 END AS pending_ok,
          (SELECT COUNT(*)::int FROM locked) AS locked_n,
          (SELECT before_email FROM locked) AS before_email,
          (SELECT active_ok FROM locked) AS active_ok,
          (SELECT collision_int FROM taken) AS collision_int
        FROM counts
      ),
      upd AS (
        UPDATE public.users
        SET email = ${nextEmail}::text
        FROM flags
        WHERE public.users.id = ${id}::uuid
          AND flags.change_hit = 0
          AND flags.locked_n = 1
          AND flags.active_ok = 1
          AND flags.collision_int = 0
          AND flags.pending_ok = 1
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
          ${updatedSummary}::text,
          jsonb_build_object(
            'hasEmail', flags.before_email IS NOT NULL,
            'maskedEmail', CASE
              WHEN flags.before_email IS NULL THEN NULL
              WHEN STRPOS(flags.before_email, '@') <= 1 THEN NULL
              ELSE LEFT(SPLIT_PART(flags.before_email, '@', 1), 1) || '***@' || SPLIT_PART(flags.before_email, '@', 2)
            END
          ),
          jsonb_build_object(
            'hasEmail', TRUE,
            'maskedEmail', ${afterMasked}::text,
            'cleared', FALSE,
            'changed', flags.changed_int = 1,
            'tokenHash', ${tokenHash}::text,
            'keepSid', NULLIF(${keepSid}::text, ''),
            'revokedAtSec', ${revokedAtSec}::int
          ),
          NULL,
          NULL
        FROM upd
        INNER JOIN flags ON TRUE
        WHERE flags.changed_int = 1
        RETURNING id
      )
      SELECT
        (SELECT change_hit FROM flags) AS change_hit,
        (SELECT changed_int FROM flags) AS changed_int,
        (SELECT pending_ok FROM flags) AS pending_ok,
        (SELECT locked_n FROM flags) AS locked_n,
        (SELECT before_email FROM flags) AS before_email,
        (SELECT active_ok FROM flags) AS active_ok,
        (SELECT collision_int FROM flags) AS collision_int,
        (SELECT id FROM upd) AS updated_id
      FROM (SELECT 1) AS _
      LEFT JOIN change_ins ON true
    `,
  ];
  const results = await sql.transaction(queries);
  const rows = Array.isArray(results) ? results[results.length - 1] : results;
  const row = firstRow(rows);
  if (!row) throw new Error("self-email confirm: invalid result");
  if (!flagHit(row.locked_n)) throw new Error("self-email confirm: user not found");
  if (!flagHit(row.active_ok)) return forbidden();
  if (!flagHit(row.pending_ok)) {
    return { ok: false, status: 401, error: SELF_EMAIL_CONFIRM_INVALID };
  }
  if (flagHit(row.change_hit)) return limited();
  if (flagHit(row.collision_int)) return emailInUse();
  if (row.updated_id) {
    const beforeEmail = storedUserEmail(row.before_email);
    if (beforeEmail !== nextEmail) clearEmailSessionKeepCache(id);
    return {
      ok: true,
      beforeEmail: beforeEmail,
      changed: beforeEmail !== nextEmail,
    };
  }
  throw new Error("self-email confirm: no update");
}
