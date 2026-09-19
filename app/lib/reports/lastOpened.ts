const KEY = "mcubed.report-opened.v1";

function readMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function markReportOpened(id: string) {
  if (typeof window === "undefined" || !id) return;
  try {
    const map = readMap();
    map[id] = new Date().toISOString();
    window.localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* ignore quota */
  }
}

export function reportOpenedAt(id: string): string | null {
  const value = readMap()[id];
  return value || null;
}

export function compareLastOpened(aId: string, aUpdated: string, bId: string, bUpdated: string): number {
  const aOpen = reportOpenedAt(aId);
  const bOpen = reportOpenedAt(bId);
  const a = aOpen || aUpdated || "";
  const b = bOpen || bUpdated || "";
  if (a === b) return 0;
  return a < b ? 1 : -1;
}
