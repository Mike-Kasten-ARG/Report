/**
 * Self-serve email-change rate limit: 3 successful changes / 24h per user.
 * Count comes from the existing masked audit_events rows (user.email_change
 * where the session user is both actor and target). No new table. Never
 * ALTER NTE_* tables. Missing audit table fails open so the write still works.
 */

import { AUDIT_ACTIONS } from "../audit/actions";
import { getSql } from "../db";

export const SELF_EMAIL_CHANGE_RATE_MAX = 3;
export const SELF_EMAIL_CHANGE_RATE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const SELF_EMAIL_RATE_LIMITED = "Too many email changes. Try again later.";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingRelation(e: unknown) {
  const msg = String((e && (e as { message?: unknown }).message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

function isPermissionError(e: unknown) {
  const msg = String((e && (e as { message?: unknown }).message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

export async function countRecentSelfEmailChanges(userId: string, now?: Date): Promise<number> {
  const id = String(userId || "").trim();
  if (!id || !UUID_RE.test(id)) return 0;
  const at = now && !isNaN(now.getTime()) ? now : new Date();
  const since = new Date(at.getTime() - SELF_EMAIL_CHANGE_RATE_WINDOW_MS).toISOString();
  try {
    const sql = getSql();
    const rows = (await sql`
      SELECT COUNT(*)::int AS n
      FROM public.audit_events
      WHERE actor_user_id = ${id}::uuid
        AND entity_id = ${id}
        AND action = ${AUDIT_ACTIONS.USER_EMAIL_CHANGE}
        AND created_at >= ${since}::timestamptz
    `) as { n?: unknown }[];
    const n = rows && rows[0] ? Number(rows[0].n) : 0;
    if (!isFinite(n) || n < 0) return 0;
    return n;
  } catch (e) {
    if (isMissingRelation(e) || isPermissionError(e)) return 0;
    console.error("[profile-email] rate-limit count failed");
    return 0;
  }
}

export async function selfEmailChangeRateLimited(userId: string, now?: Date): Promise<boolean> {
  const n = await countRecentSelfEmailChanges(userId, now);
  return n >= SELF_EMAIL_CHANGE_RATE_MAX;
}
