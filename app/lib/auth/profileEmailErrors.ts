/** Demo-login PATCH /api/me/email is 403 {error:'Forbidden'}. */
export const PROFILE_EMAIL_DEMO_ERROR = "Ask Mike cannot change email for this login.";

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
