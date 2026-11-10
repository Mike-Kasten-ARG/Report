/**
 * Preview Auth.js URL. Prod AUTH_URL / NEXTAUTH_URL stays askmike.tools.
 * On Vercel preview those env vars still point at prod, so login/sign-out
 * CSRF and redirects leave the deployment. Derive the public URL from
 * VERCEL_BRANCH_URL / VERCEL_URL (or the request Host) instead.
 * Do not change Vercel project env vars.
 */

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function stripSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function withHttps(hostOrUrl: string): string {
  const raw = stripSlash(hostOrUrl);
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return "https://" + raw.replace(/^\/+/, "");
}

export function hostOf(urlOrHost: string): string {
  const raw = str(urlOrHost);
  if (!raw) return "";
  try {
    return new URL(withHttps(raw)).host.toLowerCase();
  } catch {
    return raw.split("/")[0].toLowerCase();
  }
}

export function vercelEnvName(): string {
  return str(process.env.VERCEL_ENV).toLowerCase();
}

export function isVercelProduction(): boolean {
  return vercelEnvName() === "production";
}

export function isVercelPreview(): boolean {
  if (isVercelProduction()) return false;
  if (vercelEnvName() === "preview") return true;
  return str(process.env.VERCEL) === "1" && !!previewDeploymentHost();
}

export function previewDeploymentHost(): string {
  return str(process.env.VERCEL_BRANCH_URL) || str(process.env.VERCEL_URL);
}

export function previewDeploymentUrl(): string {
  const host = previewDeploymentHost();
  return host ? withHttps(host) : "";
}

export function configuredAuthUrl(): string {
  return stripSlash(str(process.env.AUTH_URL || process.env.NEXTAUTH_URL));
}

/** Public Auth.js base URL for this process / request. */
export function resolvedAuthUrl(requestHost?: string | null): string {
  const configured = configuredAuthUrl();
  if (isVercelProduction()) return configured;
  const preview = previewDeploymentUrl();
  if (preview && (!configured || hostOf(configured) !== hostOf(preview))) return preview;
  const reqHost = str(requestHost);
  if (reqHost && isVercelPreview() && (!configured || hostOf(configured) !== hostOf(reqHost))) {
    return withHttps(reqHost);
  }
  return configured || preview;
}

export function rewriteAbsoluteAuthUrl(url: string, requestHost?: string | null): string {
  const raw = str(url);
  const base = resolvedAuthUrl(requestHost);
  if (!raw) return base;
  if (raw.charAt(0) === "/") return (base || "") + raw;
  if (!base) return raw;
  try {
    const dest = new URL(raw);
    const origin = new URL(base).origin;
    if (dest.origin === origin) return raw;
    const configured = configuredAuthUrl();
    if (configured && dest.origin === new URL(withHttps(configured)).origin) {
      return origin + dest.pathname + dest.search + dest.hash;
    }
  } catch {
    return raw;
  }
  return raw;
}

/**
 * Point Auth.js at this deployment on preview. No-op in production.
 * Sets AUTH_TRUST_HOST so Host is trusted when AUTH_URL still mismatches.
 */
export function applyPreviewAuthUrl(): string {
  process.env.AUTH_TRUST_HOST = process.env.AUTH_TRUST_HOST || "true";
  const resolved = resolvedAuthUrl();
  if (!resolved || !isVercelPreview()) return resolved;
  const configured = configuredAuthUrl();
  if (!configured || hostOf(configured) !== hostOf(resolved)) {
    process.env.AUTH_URL = resolved;
    process.env.NEXTAUTH_URL = resolved;
  }
  return resolved;
}
