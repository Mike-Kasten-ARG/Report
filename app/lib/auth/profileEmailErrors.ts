import { isForcedDemoUser, type DemoForceUser } from "../demo/forceFlag";
import {
  SELF_EMAIL_CONFIRM_INVALID,
  SELF_EMAIL_CONFIRM_UNAVAILABLE,
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_PASSWORD_REQUIRED,
  SELF_EMAIL_RATE_LIMITED,
} from "./userEmail";

/** Demo-login PATCH /api/me/email is 403 {error:'Forbidden'}. */
export const PROFILE_EMAIL_DEMO_ERROR = "Ask Mike cannot change email for this login.";

/** Demo login has no Profile nav and a read-only /profile notice. */
export function sessionCanEditProfileEmail(user: DemoForceUser): boolean {
  return !isForcedDemoUser(user);
}

/** Middleware no-tenant 403 is {error:'Select a tenant'}; other non-demo 403s use this too. */
export const PROFILE_EMAIL_SELECT_TENANT_ERROR = "Couldn't save: select a tenant first.";

/**
 * Map PATCH /api/me/email 403 bodies to profile copy.
 * Demo stays on the demo banner. Select-a-tenant and any other non-demo 403
 * do not reuse that banner.
 */
export function profileEmailPatch403Message(error?: unknown): string {
  if (String(error || "") === "Forbidden") return PROFILE_EMAIL_DEMO_ERROR;
  return PROFILE_EMAIL_SELECT_TENANT_ERROR;
}

/**
 * Map PATCH /api/me/email save failures to inline copy (not the
 * "This page could not load" chrome). 403 keeps demo / select-a-tenant.
 */
export function profileEmailPatchSaveMessage(status: number, error?: unknown): string {
  if (status === 403) return profileEmailPatch403Message(error);
  const msg = String(error == null ? "" : error).trim();
  if (status === 401) {
    if (msg === SELF_EMAIL_PASSWORD_REQUIRED) return SELF_EMAIL_PASSWORD_REQUIRED;
    if (msg === SELF_EMAIL_PASSWORD_INCORRECT) return SELF_EMAIL_PASSWORD_INCORRECT;
    if (msg === SELF_EMAIL_CONFIRM_INVALID) return SELF_EMAIL_CONFIRM_INVALID;
    return SELF_EMAIL_PASSWORD_INCORRECT;
  }
  if (status === 429) return SELF_EMAIL_RATE_LIMITED;
  if (status === 503) return SELF_EMAIL_CONFIRM_UNAVAILABLE;
  return msg || "Couldn't save email.";
}
