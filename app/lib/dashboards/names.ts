const UNTITLED = "Untitled dashboard";

export function baseDashboardName(value: unknown, fallback = UNTITLED): string {
  const text = String(value == null ? "" : value).trim().replace(/\s+/g, " ").slice(0, 120);
  return text || fallback;
}

export function uniqueDashboardName(desired: string, taken: string[]): string {
  const base = baseDashboardName(desired);
  const used = new Set(
    taken.map(function (name) {
      return baseDashboardName(name).toLowerCase();
    })
  );
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; i < 200; i++) {
    const candidate = (base + " (" + i + ")").slice(0, 120);
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return (base + " (" + Date.now() + ")").slice(0, 120);
}

export function isUntitledDashboardName(name: string): boolean {
  const text = baseDashboardName(name);
  return /^untitled dashboard(?: \(\d+\))?$/i.test(text);
}

export function findReusableEmptyDashboard<
  T extends {
    mine: boolean;
    archived?: boolean;
    draft?: boolean;
    name: string;
    templateId?: string | null;
    scope?: string;
  }
>(
  items: T[],
  opts?: { templateId?: string; blank?: boolean; scope?: string }
): T | null {
  const templateId = opts && opts.templateId ? String(opts.templateId) : "";
  const blank = !!(opts && opts.blank);
  const scope = opts && opts.scope ? String(opts.scope) : "";
  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    if (!row.mine || row.archived || !row.draft) continue;
    if (scope && row.scope && row.scope !== scope) continue;
    if (templateId && row.templateId === templateId) return row;
    if (blank && isUntitledDashboardName(row.name)) return row;
  }
  return null;
}
