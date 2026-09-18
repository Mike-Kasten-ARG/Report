/**
 * Logo product-switcher chrome helpers.
 * The BI/CRM/Collections menu is position:absolute under the mark. Callers
 * must not clip it — overflow-hidden on the root was the #244 regression.
 * Clip the trigger/mark only so the wordmark cannot cover Demo Mode.
 */

export function productSwitcherRootClass(className: string, open: boolean): string {
  const cleaned = String(className || "")
    .split(/\s+/)
    .filter(function (token) {
      return token && !/^overflow-/.test(token);
    })
    .join(" ");
  return ["relative", "min-w-0", "overflow-visible", open ? "z-[90]" : "z-10", cleaned]
    .filter(Boolean)
    .join(" ");
}

/** True when a ProductSwitcher JSX tag would clip the absolute product menu. */
export function productSwitcherJsxClipsMenu(tag: string): boolean {
  return /overflow-hidden/.test(tag);
}

export function productSwitcherJsxTags(source: string): string[] {
  const out: string[] = [];
  const re = /<ProductSwitcher\b[\s\S]*?\/>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) out.push(match[0]);
  return out;
}
