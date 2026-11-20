/**
 * JWT session keep/revoke after an applied email change. No DDL — the
 * latest public.audit_events user.email_change row for this entity
 * carries keepSid and revokedAtSec. Lookup is entity_id only so an
 * admin change (actor ≠ target, keepSid null) still revokes the
 * target. Other devices (different sid, older iat) drop; the current
 * sid and later logins stay. Fail open on lookup errors.
 */

import { getSql } from "../db";
import { AUDIT_ACTIONS } from "../audit/actions";
import { boundTtlCache, DEFAULT_LIVE_SESSION_TTL_MS, LIVE_SESSION_CACHE_MAX } from "./liveSessionUserState";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type EmailSessionKeep = {
  keepSid: string;
  revokedAtSec: number;
};

const keepCache = new Map<string, { at: number; keep: EmailSessionKeep | null }>();
const keepInflight = new Map<string, Promise<EmailSessionKeep | null>>();

type EmailSessionKeepQuery = (userId: string) => Promise<EmailSessionKeep | null>;
let keepQueryForTests: EmailSessionKeepQuery | null = null;

/** Test hook — production always uses queryEmailSessionKeep. */
export function setEmailSessionKeepQueryForTests(fn: EmailSessionKeepQuery | null) {
  keepQueryForTests = fn;
}

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function clearEmailSessionKeepCache(userId?: string) {
  const id = str(userId);
  if (id) keepCache.delete(id);
  else keepCache.clear();
  keepInflight.clear();
}

export function emailSessionStillValid(opts: {
  sid: string;
  iatSec: number;
  keep: EmailSessionKeep | null;
}) {
  const keep = opts.keep;
  if (!keep || !keep.revokedAtSec) return true;
  const sid = str(opts.sid);
  if (sid && sid === keep.keepSid) return true;
  const iat = Number(opts.iatSec);
  const iatSec = Number.isFinite(iat) ? iat : 0;
  return iatSec >= keep.revokedAtSec;
}

function firstRow(rows: unknown): Record<string, unknown> | null {
  if (!Array.isArray(rows) || !rows[0] || typeof rows[0] !== "object") return null;
  return rows[0] as Record<string, unknown>;
}

async function queryEmailSessionKeep(userId: string): Promise<EmailSessionKeep | null> {
  const sql = getSql();
  const rows = await sql`
    /* email_session_keep */
    SELECT
      after_json->>'keepSid' AS keep_sid,
      after_json->>'revokedAtSec' AS revoked_at_sec
    FROM public.audit_events
    WHERE entity_id = ${userId}::text
      AND action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE}::text
      AND after_json ? 'revokedAtSec'
    ORDER BY created_at DESC
    LIMIT 1
  `;
  const row = firstRow(rows);
  if (!row) return null;
  const revokedAtSec = Number(row.revoked_at_sec);
  if (!Number.isFinite(revokedAtSec) || revokedAtSec <= 0) return null;
  return { keepSid: str(row.keep_sid), revokedAtSec: Math.floor(revokedAtSec) };
}

export async function lookupEmailSessionKeep(userId: string): Promise<EmailSessionKeep | null> {
  const id = str(userId);
  if (!id || !UUID_RE.test(id)) return null;
  const now = Date.now();
  boundTtlCache(keepCache, now, DEFAULT_LIVE_SESSION_TTL_MS, LIVE_SESSION_CACHE_MAX);
  const hit = keepCache.get(id);
  if (hit && now - hit.at <= DEFAULT_LIVE_SESSION_TTL_MS) return hit.keep;
  const existing = keepInflight.get(id);
  if (existing) return existing;
  const pending = (async function () {
    const keep = keepQueryForTests ? await keepQueryForTests(id) : await queryEmailSessionKeep(id);
    keepCache.set(id, { at: Date.now(), keep: keep });
    return keep;
  })();
  keepInflight.set(id, pending);
  try {
    return await pending;
  } finally {
    keepInflight.delete(id);
  }
}

export function sessionSidFromUnknown(value: unknown) {
  const text = str(value);
  return text && UUID_RE.test(text) ? text : "";
}

export function revokedAtSecFromDate(now?: Date) {
  const at = now && !isNaN(now.getTime()) ? now : new Date();
  return Math.floor(at.getTime() / 1000);
}
