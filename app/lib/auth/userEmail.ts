/**
 * users.email helpers. The column already exists on public.users — no DDL.
 * Normalize: trim + lowercase, blank → null. Simple format check only.
 * Editing OTHER users stays Master-only (decideUserEmailWrite).
 * A signed-in user may set or clear THEIR OWN email (decideSelfUserEmailWrite).
 */

import { isForcedDemoUser } from "../demo/forceFlag";

export const USER_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USER_EMAIL_MAX = 254;
export const INVALID_EMAIL_FIELD_ERROR = "Couldn't save: invalid email";
export const SELF_EMAIL_RECIPIENT_ERROR = "Recipient cannot be supplied";
export const SELF_EMAIL_PASSWORD_REQUIRED = "Current password is required";
export const SELF_EMAIL_PASSWORD_INCORRECT = "Current password is incorrect";
export const SELF_EMAIL_RATE_LIMITED = "Too many attempts. Try again later.";
/** Collision with another user. Does not confirm that account exists. */
export const USER_EMAIL_IN_USE = "That email can't be used. Choose a different email.";
export const SELF_EMAIL_CONFIRM_SENT = "Check your new inbox to confirm this change.";
export const SELF_EMAIL_CONFIRM_UNAVAILABLE = "Couldn't send a confirmation email. Try again later.";
export const SELF_EMAIL_CONFIRM_INVALID = "That confirmation link is invalid or has expired.";
export const SELF_EMAIL_CONFIRM_TTL_MS = 2 * 60 * 60 * 1000;
/** Two-key advisory lock namespace; do not collide with Ask-send 872011. */
export const USER_EMAIL_LOCK_NS = 872012;
/** Prefix for the address advisory lock: hashtext('email:' || lower(btrim(new))). */
export const USER_EMAIL_ADDR_LOCK_PREFIX = "email:";

export {
  PROFILE_EMAIL_API,
  PROFILE_EMAIL_CONFIRM_API,
  PROFILE_EMAIL_CONFIRM_HREF,
  PROFILE_HREF,
} from "./profileHref";

/** Body keys that would retarget the write or override the recipient. `email` is the value, not a target. */
export const SELF_EMAIL_FORBIDDEN_BODY_KEYS = [
  "userid",
  "user_id",
  "id",
  "target",
  "targetuserid",
  "target_userid",
  "target_user_id",
  "targetid",
  "target_id",
  "to",
  "cc",
  "bcc",
  "recipients",
] as const;

const SELF_EMAIL_FORBIDDEN_KEY_SET: Record<string, true> = {};
for (let i = 0; i < SELF_EMAIL_FORBIDDEN_BODY_KEYS.length; i++) {
  SELF_EMAIL_FORBIDDEN_KEY_SET[SELF_EMAIL_FORBIDDEN_BODY_KEYS[i]] = true;
}

export class UserEmailError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "UserEmailError";
    this.status = status;
  }
}

export function isUserEmailError(value: unknown): value is UserEmailError {
  if (!value || typeof value !== "object") return false;
  const row = value as { name?: unknown; status?: unknown };
  return row.name === "UserEmailError" && (row.status === 400 || row.status === 403 || row.status === 409);
}

export function storedUserEmail(value: unknown): string | null {
  const text = String(value == null ? "" : value).trim().toLowerCase();
  return text || null;
}

/** Trim + lowercase. Blank becomes null. Invalid format or length > 254 throws 400. */
export function normalizeUserEmail(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim().toLowerCase();
  if (!text) return null;
  if (text.length > USER_EMAIL_MAX || !USER_EMAIL_RE.test(text)) {
    throw new UserEmailError(400, "Invalid email");
  }
  return text;
}

/**
 * Mask for the session user only. Example: pat@example.com → p***@example.com.
 * Never returns the full address.
 */
export function maskUserEmail(value: unknown): string | null {
  const email = storedUserEmail(value);
  if (!email) return null;
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const first = local.charAt(0) || "";
  return first + "***@" + domain;
}

/** Map API "Invalid email" to the inline field copy. Other errors stay page-level. */
export function adminUserEmailFieldError(apiError: unknown): string | null {
  const message = String(apiError == null ? "" : apiError).trim().toLowerCase();
  if (message === "invalid email") return INVALID_EMAIL_FIELD_ERROR;
  return null;
}

export type UserEmailAuditSnapshot = {
  changed: boolean;
  cleared: boolean;
  before: { hasEmail: boolean; maskedEmail: string | null };
  after: { hasEmail: boolean; maskedEmail: string | null; cleared: boolean; changed: boolean };
};

/** Audit payload: actor/target live on the event; this is the changed/cleared flag only. */
export function userEmailAuditPayload(beforeEmail: unknown, afterEmail: unknown): UserEmailAuditSnapshot {
  const before = storedUserEmail(beforeEmail);
  const after = storedUserEmail(afterEmail);
  const changed = before !== after;
  const cleared = changed && !after;
  return {
    changed: changed,
    cleared: cleared,
    before: { hasEmail: !!before, maskedEmail: maskUserEmail(before) },
    after: { hasEmail: !!after, maskedEmail: maskUserEmail(after), cleared: cleared, changed: changed },
  };
}

/** Master-only. Non-master writes of OTHER users are 403. */
export function decideUserEmailWrite(opts: { actorIsMaster: boolean; email: unknown }): string | null {
  const email = normalizeUserEmail(opts.email);
  if (!opts.actorIsMaster) {
    throw new UserEmailError(403, "Forbidden");
  }
  return email;
}

export function selfEmailBodyHasForbiddenKey(body: unknown): boolean {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const keys = Object.keys(body as Record<string, unknown>);
  for (let i = 0; i < keys.length; i++) {
    if (SELF_EMAIL_FORBIDDEN_KEY_SET[keys[i].toLowerCase()]) return true;
  }
  return false;
}

/** Current password from PATCH /api/me/email. Do not trim; do not log. */
export function currentPasswordFromBody(body: unknown): string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "";
  const value = (body as { password?: unknown }).password;
  if (typeof value !== "string") return "";
  return value;
}

/**
 * Session-self email write. Acts only on the session user id.
 * Demo / force_demo is 403. Any user id, target, to, cc, or other recipient field is 400.
 * Empty / blank email clears. Never accepts a target user other than the session.
 */
export function decideSelfUserEmailWrite(opts: {
  sessionUserId: string;
  forceDemo?: boolean;
  force_demo?: boolean;
  username?: string | null;
  email: unknown;
  body?: unknown;
}): string | null {
  if (
    isForcedDemoUser({
      forceDemo: opts.forceDemo,
      force_demo: opts.force_demo,
      username: opts.username,
    })
  ) {
    throw new UserEmailError(403, "Forbidden");
  }
  const sessionUserId = String(opts.sessionUserId == null ? "" : opts.sessionUserId).trim();
  if (!sessionUserId) {
    throw new UserEmailError(403, "Forbidden");
  }
  if (selfEmailBodyHasForbiddenKey(opts.body)) {
    throw new UserEmailError(400, SELF_EMAIL_RECIPIENT_ERROR);
  }
  if (
    !opts.body ||
    typeof opts.body !== "object" ||
    Array.isArray(opts.body) ||
    !Object.prototype.hasOwnProperty.call(opts.body, "email")
  ) {
    throw new UserEmailError(400, "Invalid request");
  }
  return normalizeUserEmail(opts.email);
}
