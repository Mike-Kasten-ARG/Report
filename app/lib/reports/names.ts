const UNTITLED = "Untitled report";

export function baseReportName(value: unknown, fallback = UNTITLED): string {
  const text = String(value == null ? "" : value).trim().replace(/\s+/g, " ").slice(0, 120);
  return text || fallback;
}

export function uniqueReportName(desired: string, taken: string[]): string {
  const base = baseReportName(desired);
  const used = new Set(
    taken.map(function (name) {
      return baseReportName(name).toLowerCase();
    })
  );
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; i < 200; i++) {
    const candidate = (base + " (" + i + ")").slice(0, 120);
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return (base + " (" + Date.now() + ")").slice(0, 120);
}

export function isUntitledName(name: string): boolean {
  const text = baseReportName(name);
  return /^untitled report(?: \(\d+\))?$/i.test(text);
}

export function stripCopySuffix(name: string): string {
  return baseReportName(name).replace(/\s+\((?:copy|\d+)\)$/i, "");
}

export function findReusableEmpty<
  T extends { mine: boolean; archived?: boolean; draft?: boolean; name: string; templateId?: string | null }
>(
  items: T[],
  opts?: { templateId?: string; blank?: boolean }
): T | null {
  const templateId = opts && opts.templateId ? String(opts.templateId) : "";
  const blank = !!(opts && opts.blank);
  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    if (!row.mine || row.archived || !row.draft) continue;
    if (templateId && row.templateId === templateId) return row;
    if (blank && isUntitledName(row.name)) return row;
  }
  return null;
}
