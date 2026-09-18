/**
 * Ask Mike answer polish — strip literal markdown bold and placeholder CRM hosts.
 * Used by the Ask pipeline and the drawer so users never see `**` or yourcrm.com.
 */

export function stripAskMarkdownBold(text: string): string {
  return String(text == null ? "" : text).replace(/\*\*/g, "");
}

function crmPathFromPlaceholder(path: string, fallback = "/crm"): string {
  const raw = String(path || "").trim();
  if (!raw || raw === "/") return fallback;
  if (raw.indexOf("/crm") === 0) return raw;
  return raw.charAt(0) === "/" ? "/crm" + raw : fallback;
}

export function rewriteAskPlaceholderUrls(text: string): string {
  return String(text == null ? "" : text).replace(
    /https?:\/\/(?:www\.)?yourcrm\.com(?::\d+)?(\/[^\s<>"'`)\]]*)?/gi,
    function (_full, path) {
      return crmPathFromPlaceholder(path || "/crm");
    }
  );
}

export function polishAskAnswer(text: string): string {
  return stripAskMarkdownBold(rewriteAskPlaceholderUrls(text));
}

export function sanitizeAskHref(href: string, fallback = "/crm"): string {
  const raw = String(href == null ? "" : href).trim();
  if (!raw) return fallback;
  if (raw.charAt(0) === "/") return raw;
  if (/^https?:\/\/(?:www\.)?yourcrm\.com/i.test(raw)) {
    try {
      const url = new URL(raw);
      return crmPathFromPlaceholder(url.pathname + (url.search || ""), fallback);
    } catch {
      return fallback;
    }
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
