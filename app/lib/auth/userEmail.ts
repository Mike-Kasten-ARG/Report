/**
 * users.email helpers. The column already exists on public.users — no DDL.
 * Normalize: trim + lowercase, blank → null. Simple format check only.
 * Writes are Master-only (Ask Mike Admin gate).
 */

export const USER_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USER_EMAIL_MAX = 254;
export const INVALID_EMAIL_FIELD_ERROR = "Couldn't save: invalid email";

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
  return row.name === "UserEmailError" && (row.status === 400 || row.status === 403);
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

/** Master-only. Non-master writes are 403. */
export function decideUserEmailWrite(opts: { actorIsMaster: boolean; email: unknown }): string | null {
  const email = normalizeUserEmail(opts.email);
  if (!opts.actorIsMaster) {
    throw new UserEmailError(403, "Forbidden");
  }
  return email;
}
