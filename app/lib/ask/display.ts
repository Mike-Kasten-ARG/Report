/**
 * Ask Mike answer polish — strip literal markdown bold and placeholder hosts.
 * Used by the Ask pipeline and the drawer so users never see `**`,
 * yourcrm.com, example.com, or your-dashboard-url.
 */

export function stripAskMarkdownBold(text: string): string {
  return String(text == null ? "" : text).replace(/\*\*/g, "");
}

const IN_APP_PREFIXES = [
  "/invoice-dash",
  "/executive-overview",
  "/executive-scorecards",
  "/executive-scorecard-sliders",
  "/mikes-360",
  "/ar-ap-dash",
  "/inventory-dash",
  "/operations-dash",
  "/open-order-dash",
  "/purchasing-dash",
  "/gl-dash",
  "/crm",
  "/collections",
];

const PLACEHOLDER_HOST =
  /^(?:www\.)?(?:yourcrm\.com|example\.com|your-dashboard-url(?:\.com)?|yourdashboard(?:url)?\.com)$/i;

function isInAppPath(path: string) {
  const raw = String(path || "").split("?")[0];
  for (let i = 0; i < IN_APP_PREFIXES.length; i++) {
    if (raw === IN_APP_PREFIXES[i] || raw.indexOf(IN_APP_PREFIXES[i] + "/") === 0) return true;
  }
  return false;
}

function inAppPathFromPlaceholder(path: string, fallback = "/executive-overview"): string {
  const raw = String(path || "").trim();
  if (!raw || raw === "/") return fallback;
  if (isInAppPath(raw)) return raw;
  if (raw.indexOf("/crm") === 0) return raw;
  if (raw.charAt(0) === "/") {
    const lower = raw.toLowerCase();
    if (lower.indexOf("variance") >= 0) return "/invoice-dash/variance";
    if (lower.indexOf("scorecard") >= 0) return "/executive-scorecards/sales";
    if (lower.indexOf("brief") >= 0 || lower.indexOf("overview") >= 0) return "/executive-overview";
    if (lower.indexOf("360") >= 0 && lower.indexOf("sales") >= 0) return "/mikes-360/salesman";
    return fallback;
  }
  return fallback;
}

function crmPathFromPlaceholder(path: string, fallback = "/crm"): string {
  const raw = String(path || "").trim();
  if (!raw || raw === "/") return fallback;
  if (isInAppPath(raw)) return raw;
  if (raw.indexOf("/crm") === 0) return raw;
  return raw.charAt(0) === "/" ? "/crm" + raw : fallback;
}

export function rewriteAskPlaceholderUrls(text: string): string {
  let out = String(text == null ? "" : text).replace(
    /https?:\/\/(?:www\.)?(yourcrm\.com|example\.com|your-dashboard-url(?:\.com)?|yourdashboard(?:url)?\.com)(?::\d+)?(\/[^\s<>"'`)\]]*)?/gi,
    function (_full, host, path) {
      const p = path || "/";
      if (/yourcrm\.com/i.test(String(host || ""))) return crmPathFromPlaceholder(p, "/crm");
      return inAppPathFromPlaceholder(p, "/executive-overview");
    }
  );
  out = out.replace(/\b(?:your-dashboard-url|yourdashboardurl)\b/gi, "/executive-overview");
  return out;
}

export function polishAskAnswer(text: string): string {
  return stripAskMarkdownBold(rewriteAskPlaceholderUrls(text));
}

export function sanitizeAskHref(href: string, fallback = "/crm"): string {
  const raw = String(href == null ? "" : href).trim();
  if (!raw) return fallback;
  if (raw.charAt(0) === "/") return raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (PLACEHOLDER_HOST.test(url.hostname)) {
        const path = url.pathname + (url.search || "");
        if (/yourcrm\.com/i.test(url.hostname) && !isInAppPath(url.pathname)) {
          return crmPathFromPlaceholder(path, fallback);
        }
        return inAppPathFromPlaceholder(path, fallback === "/crm" ? "/executive-overview" : fallback);
      }
    } catch {
      return fallback;
    }
  }
  if (/^(?:your-dashboard-url|yourdashboardurl)$/i.test(raw)) {
    return fallback === "/crm" ? "/executive-overview" : fallback;
  }
  return raw;
}

export function sanitizeAskLinkList<T extends { href?: string | null; label?: string | null }>(
  rows?: T[] | null,
  fallback = "/crm"
): T[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row) continue;
    out.push(Object.assign({}, row, { href: sanitizeAskHref(String(row.href || ""), fallback) }));
  }
  return out;
}
