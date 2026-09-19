/**
 * List-sort glue for Dashboard Builder last-opened.
 *
 * Coder 2 owns persistence (do not implement here):
 *   - tables / store: dashboard_last_opened or builder opens
 *   - spec APIs: POST/GET /api/dashboard-builder/last-opened
 *   - published branch (cursor/dash-builder-persistence-5f26): GET /api/builder/opens?kind=dashboard
 *     returns { opens: [{ itemId, openedAt, kind }] } and may also stamp lastOpenedAt on list rows
 *   - saved-views + localStorage migrate-once stay on Coder 2
 *
 * This module is READ-ONLY. It never POSTs last-opened, never imports localStorage,
 * never dual-writes, and never invents askmike.dashboard.* / dashboardBuilder.savedViews.
 * Temporary client sort falls back to updatedAt until a GET succeeds.
 */

export const CODER2_LAST_OPENED_GET = "/api/dashboard-builder/last-opened";
/** Published Coder 2 read path (bc-316513c5). Spec path above is tried first. */
export const CODER2_BUILDER_OPENS_GET = "/api/builder/opens?kind=dashboard";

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
      const id =
        (typeof item.itemId === "string" && item.itemId) ||
        (typeof item.id === "string" && item.id) ||
        (typeof item.dashboardId === "string" && item.dashboardId) ||
        "";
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
  takeList(obj.opens);
  takeList(obj.lastOpened);
  return out;
}

async function readOpenedGet(url: string): Promise<Record<string, string>> {
  const res = await fetch(url);
  if (!res.ok) return {};
  const data = await res.json().catch(function () {
    return null;
  });
  return parseLastOpenedPayload(data);
}

export async function fetchCoder2LastOpened(): Promise<Record<string, string>> {
  if (typeof fetch !== "function") return {};
  try {
    const spec = await readOpenedGet(CODER2_LAST_OPENED_GET);
    if (Object.keys(spec).length) return spec;
  } catch {
    /* spec route not published yet */
  }
  try {
    return await readOpenedGet(CODER2_BUILDER_OPENS_GET);
  } catch {
    return {};
  }
}
