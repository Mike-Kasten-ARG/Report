/**
 * users.email helpers. The column already exists on public.users — no DDL.
 * Normalize: trim + lowercase, blank → null. Simple format check only.
 */

export const USER_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

/** Trim + lowercase. Blank becomes null. Invalid format throws 400. */
export function normalizeUserEmail(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim().toLowerCase();
  if (!text) return null;
  if (!USER_EMAIL_RE.test(text)) {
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

export function actorCanSetUserEmail(opts: {
  actorIsMaster: boolean;
  actorTenantIds: string[];
  targetTenantIds: string[];
}): boolean {
  if (opts.actorIsMaster) return true;
  const actor = opts.actorTenantIds || [];
  const target = opts.targetTenantIds || [];
  for (let i = 0; i < actor.length; i++) {
    const left = String(actor[i] || "").trim();
    if (!left) continue;
    for (let j = 0; j < target.length; j++) {
      if (left === String(target[j] || "").trim()) return true;
    }
  }
  return false;
}

/** Master may set any. Tenant admin only if the target user shares a tenant. */
export function decideUserEmailWrite(opts: {
  actorIsMaster: boolean;
  actorTenantIds: string[];
  targetTenantIds: string[];
  email: unknown;
}): string | null {
  const email = normalizeUserEmail(opts.email);
  if (
    !actorCanSetUserEmail({
      actorIsMaster: !!opts.actorIsMaster,
      actorTenantIds: opts.actorTenantIds,
      targetTenantIds: opts.targetTenantIds,
    })
  ) {
    throw new UserEmailError(403, "Forbidden");
  }
  return email;
}
