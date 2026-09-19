/**
 * List-sort glue for Dashboard Builder last-opened.
 *
 * Coder 2 owns persistence (do not implement here):
 *   - tables: dashboard_last_opened, dashboard_saved_views
 *   - APIs: POST/GET /api/dashboard-builder/last-opened
 *           GET|POST /api/dashboard-builder/saved-views
 *           PATCH|DELETE /api/dashboard-builder/saved-views/[id]
 *   - localStorage migrate-once for askmike.dashboard.* / dashboardBuilder.savedViews
 *
 * This module is READ-ONLY. It never writes last-opened or saved-views,
 * never dual-writes, and never invents a competing localStorage schema.
 * Temporary client sort falls back to updatedAt until Coder 2's GET lands.
 */

export const CODER2_LAST_OPENED_GET = "/api/dashboard-builder/last-opened";

export function compareDashboardOpened(
  aUpdated: string,
  aOpened: string | null | undefined,
  bUpdated: string,
  bOpened: string | null | undefined
): number {
  const a = aOpened || aUpdated || "";
  const b = bOpened || bUpdated || "";
  if (a === b) return 0;
  return a < b ? 1 : -1;
}

export function parseLastOpenedPayload(data: unknown): Record<string, string> {
  if (!data || typeof data !== "object") return {};
  const obj = data as Record<string, unknown>;
  const out: Record<string, string> = {};

  function takeMap(raw: unknown) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const map = raw as Record<string, unknown>;
    Object.keys(map).forEach(function (id) {
      const value = map[id];
      if (typeof value === "string" && value) out[id] = value;
      else if (value && typeof value === "object") {
        const nested = value as Record<string, unknown>;
        const iso = nested.lastOpenedAt || nested.openedAt || nested.at;
        if (typeof iso === "string" && iso) out[id] = iso;
      }
    });
  }

  function takeList(raw: unknown) {
    if (!Array.isArray(raw)) return;
    for (let i = 0; i < raw.length; i++) {
      const row = raw[i];
      if (!row || typeof row !== "object") continue;
      const item = row as Record<string, unknown>;
      const id = typeof item.id === "string" ? item.id : typeof item.dashboardId === "string" ? item.dashboardId : "";
      const iso =
        (typeof item.lastOpenedAt === "string" && item.lastOpenedAt) ||
        (typeof item.openedAt === "string" && item.openedAt) ||
        (typeof item.at === "string" && item.at) ||
        "";
      if (id && iso) out[id] = iso;
    }
  }

  takeMap(obj.lastOpened);
  takeMap(obj.lastOpenedAt);
  takeMap(obj.opened);
  takeList(obj.items);
  takeList(obj.dashboards);
  takeList(obj.lastOpened);
  return out;
}

export async function fetchCoder2LastOpened(): Promise<Record<string, string>> {
  if (typeof fetch !== "function") return {};
  try {
    const res = await fetch(CODER2_LAST_OPENED_GET);
    if (!res.ok) return {};
    const data = await res.json().catch(function () {
      return null;
    });
    return parseLastOpenedPayload(data);
  } catch {
    return {};
  }
}
