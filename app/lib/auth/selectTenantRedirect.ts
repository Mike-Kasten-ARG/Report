export const SELECT_TENANT_REASON = "tenant-unavailable";
export const SELECT_TENANT_UNAVAILABLE_PATH = "/login/select-tenant?reason=" + SELECT_TENANT_REASON;
export const SELECT_A_TENANT = "Select a tenant";

function requestUrl(input: unknown): string {
  if (typeof input === "string") return input;
  if (input && typeof input === "object") {
    const rec = input as { url?: unknown };
    if (rec.url != null) return String(rec.url);
  }
  return "";
}

export function isExcludedSelectTenantApi(url: string): boolean {
  try {
    const path = url.indexOf("://") >= 0 ? new URL(url).pathname : url.split("?")[0];
    if (path.indexOf("/api/auth/") === 0) return true;
    if (path.indexOf("/api/admin/") === 0) return true;
    return false;
  } catch {
    return true;
  }
}

export function shouldRedirectToTenantPicker(opts: {
  url?: unknown;
  status?: unknown;
  error?: unknown;
}): boolean {
  if (Number(opts.status) !== 403) return false;
  if (String(opts.error || "") !== SELECT_A_TENANT) return false;
  const url = requestUrl(opts.url);
  if (!url) return false;
  if (url.indexOf("/api/") < 0 && url.indexOf("api/") !== 0) return false;
  if (isExcludedSelectTenantApi(url)) return false;
  return true;
}

export async function readSelectTenantError(res: {
  clone?: () => { json?: () => Promise<unknown> };
  json?: () => Promise<unknown>;
}): Promise<string> {
  try {
    const source = res.clone ? res.clone() : res;
    if (!source || typeof source.json !== "function") return "";
    const data = (await source.json()) as { error?: unknown };
    return String((data && data.error) || "");
  } catch {
    return "";
  }
}
