/**
 * Public counsel pages. Unauthenticated visitors must reach these without
 * bouncing to /login. Keep this list the single source of truth for
 * middleware, AppShell chrome, and the login-gate theme.
 */
export const LEGAL_BRAND_NAME = "AskMike.AI";
export const LEGAL_PRODUCT_NAME = "Ask Mike";
export const LEGAL_COMPANY_LINE = "an MCubed company";
/** Canonical company string for counsel-facing copy. */
export const LEGAL_COMPANY_FULL = "AskMike.AI, an MCubed company";
export const LEGAL_CONTACT_EMAIL = "info@mcubedbi.net";
/** Shared date line on every legal page. */
export const LEGAL_EFFECTIVE_DATE = "Effective October 16, 2026";
export const LEGAL_PUBLIC_SITE = "askmike.tools";

/** Canonical public routes plus aliases. `/legal` covers the full counsel pack. */
export const PUBLIC_LEGAL_PATHS = [
  "/privacy",
  "/privacy-policy",
  "/terms",
  "/terms-of-service",
  "/legal",
] as const;

export function isPublicLegalPath(pathname: string | null | undefined): boolean {
  const path = String(pathname || "").split("?")[0];
  if (!path) return false;
  for (let i = 0; i < PUBLIC_LEGAL_PATHS.length; i++) {
    const prefix = PUBLIC_LEGAL_PATHS[i];
    if (path === prefix || path.startsWith(prefix + "/")) return true;
  }
  return false;
}
