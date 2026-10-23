/**
 * Ask Mike answer polish — strip literal markdown bold and placeholder hosts.
 * Used by the Ask pipeline and the drawer so users never see `**`,
 * yourcrm.com, example.com, or your-dashboard-url.
 */

import { overlaySalesmanQueryValue } from "../demo/overlay";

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

function decodeSalesmanQueryValue(raw: string) {
  const text = String(raw == null ? "" : raw);
  try {
    return decodeURIComponent(text.replace(/\+/g, " ")).trim();
  } catch {
    return text.replace(/\+/g, " ").trim();
  }
}

function encodeSalesmanQueryValue(raw: string) {
  return encodeURIComponent(raw).replace(/%20/g, "+");
}

/** Rewrite salesman= query params to Demo overlay names/codes. */
export function overlayAskSalesmanHref(href: string): string {
  const raw = String(href == null ? "" : href);
  if (!raw) return raw;
  const q = raw.indexOf("?");
  if (q < 0) return raw;
  const path = raw.slice(0, q);
  const hashAt = raw.indexOf("#", q + 1);
  const search = hashAt >= 0 ? raw.slice(q + 1, hashAt) : raw.slice(q + 1);
  const hash = hashAt >= 0 ? raw.slice(hashAt) : "";
  const params = new URLSearchParams(search);
  const salesman = params.get("salesman");
  if (!salesman || salesman.trim().toLowerCase() === "all") return raw;
  const next = overlaySalesmanQueryValue(salesman);
  if (!next || next === salesman) return raw;
  params.set("salesman", next);
  return path + "?" + params.toString() + hash;
}

/** Rewrite salesman= in visible markdown / prose so Inform codes never render. */
export function overlayAskVisibleSalesmanLinks(text: string): string {
  return String(text == null ? "" : text).replace(
    /([?&]salesman=)([^&#\s)\]\"']+)/gi,
    function (_full, prefix: string, value: string) {
      const decoded = decodeSalesmanQueryValue(value);
      if (!decoded || decoded.toLowerCase() === "all") return prefix + value;
      const next = overlaySalesmanQueryValue(decoded);
      if (!next || next === decoded) return prefix + value;
      return prefix + encodeSalesmanQueryValue(next);
    }
  );
}

export function overlayAskSalesmanMentions(text: string, rawNames?: string[] | null): string {
  let next = overlayAskVisibleSalesmanLinks(text);
  const list = Array.isArray(rawNames) ? rawNames : [];
  for (let i = 0; i < list.length; i++) {
    const raw = String(list[i] || "").trim();
    if (!raw || raw.toLowerCase() === "all" || raw.length < 2) continue;
    const demo = overlaySalesmanQueryValue(raw);
    if (!demo || demo === raw) continue;
    if (next.indexOf(raw) >= 0) next = next.split(raw).join(demo);
    const plus = raw.replace(/ /g, "+");
    if (plus !== raw && next.indexOf(plus) >= 0) next = next.split(plus).join(demo.replace(/ /g, "+"));
    const enc = encodeURIComponent(raw);
    if (enc !== raw && next.indexOf(enc) >= 0) next = next.split(enc).join(encodeURIComponent(demo));
  }
  return next;
}

export function overlayAskLinkList<T extends { href?: string | null }>(rows?: T[] | null): T[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row) continue;
    out.push(Object.assign({}, row, { href: overlayAskSalesmanHref(String(row.href || "")) }));
  }
  return out;
}

export function hrefHasProductFilter(href: string) {
  const raw = String(href || "").trim();
  const q = raw.indexOf("?");
  if (q < 0) return false;
  const params = new URLSearchParams(raw.slice(q + 1));
  const sku = String(params.get("product") || params.get("prod") || "").trim();
  return !!(sku && sku.toLowerCase() !== "all");
}

export function isAskSkuLinkTurn(
  sources?: { href?: string | null }[] | null,
  nextSteps?: { href?: string | null }[] | null
) {
  const lists = [sources, nextSteps];
  for (let i = 0; i < lists.length; i++) {
    const rows = lists[i];
    if (!Array.isArray(rows)) continue;
    for (let j = 0; j < rows.length; j++) {
      if (hrefHasProductFilter(String(rows[j] && rows[j].href ? rows[j].href : ""))) return true;
    }
  }
  return false;
}

const PROSE_MARGIN_ORDERS = "(?:invoice-dash/margin|open-order-dash/orders)";
const PROSE_MD_LINK = new RegExp("\\[([^\\]]+)\\]\\((/" + PROSE_MARGIN_ORDERS + "(?:\\?[^)\\s]*)?)\\)", "g");
const PROSE_BARE_PATH = new RegExp("(?<![\\w/])/" + PROSE_MARGIN_ORDERS + "(?:\\?[^\\s)\\]]*)?", "g");

function proseHrefPath(href: string) {
  const raw = String(href || "").trim();
  const q = raw.indexOf("?");
  return q >= 0 ? raw.slice(0, q) : raw;
}

function pickScopedProseHref(
  href: string,
  label: string,
  nextSteps?: { label?: string | null; href?: string | null }[] | null,
  sources?: { label?: string | null; href?: string | null }[] | null
) {
  const pool: { label?: string | null; href?: string | null }[] = [];
  const steps = Array.isArray(nextSteps) ? nextSteps : [];
  const srcs = Array.isArray(sources) ? sources : [];
  for (let i = 0; i < steps.length; i++) pool.push(steps[i]);
  for (let i = 0; i < srcs.length; i++) pool.push(srcs[i]);
  const path = proseHrefPath(href);
  for (let i = 0; i < pool.length; i++) {
    const rowHref = String(pool[i] && pool[i].href ? pool[i].href : "");
    if (hrefHasProductFilter(rowHref) && proseHrefPath(rowHref) === path) return rowHref;
  }
  const want = String(label || "").trim().toLowerCase();
  if (want) {
    for (let i = 0; i < pool.length; i++) {
      const rowHref = String(pool[i] && pool[i].href ? pool[i].href : "");
      const rowLabel = String(pool[i] && pool[i].label ? pool[i].label : "").trim().toLowerCase();
      if (hrefHasProductFilter(rowHref) && rowLabel === want) return rowHref;
    }
  }
  return "";
}

/**
 * Rewrite margin/orders dash links in Ask prose to a scoped nextStep/source href.
 * No-op unless a chip already carries product=/prod=. Never invents a tenant
 * prefix — uses the step href as-is. Unmatched markdown keeps the label;
 * unmatched bare paths stay so the sentence does not go hollow.
 */
export function scopeAskProseDashLinks(
  answer: string,
  nextSteps?: { label?: string | null; href?: string | null }[] | null,
  sources?: { label?: string | null; href?: string | null }[] | null
): string {
  const text = String(answer == null ? "" : answer);
  if (!isAskSkuLinkTurn(sources, nextSteps)) return text;
  let out = text;
  out = out.replace(PROSE_MD_LINK, function (full, label: string, href: string) {
    const match = pickScopedProseHref(href, label, nextSteps, sources);
    if (match) return "[" + label + "](" + match + ")";
    if (hrefHasProductFilter(href)) return full;
    return label;
  });
  out = out.replace(PROSE_BARE_PATH, function (href: string) {
    const match = pickScopedProseHref(href, "", nextSteps, sources);
    if (match) return match;
    return href;
  });
  return out;
}
