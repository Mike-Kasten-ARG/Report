import {
  DASHBOARD_BUILDER_LAST_OPENED_PATH,
  LEGACY_DASHBOARD_OPENED_KEYS,
} from "../dashboardBuilder/contract";
import {
  DASHBOARD_OPENED_STORAGE_KEY,
  REPORT_OPENED_STORAGE_KEY,
  type BuilderOpenKind,
  type BuilderOpenRow,
} from "./types";
import { parseOpenedMap } from "./normalize";

function readLocalMap(key: string): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    return parseOpenedMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

function writeLocalMap(key: string, map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(map));
  } catch {
    /* ignore quota */
  }
}

export function localOpenedStorageKey(kind: BuilderOpenKind): string {
  return kind === "dashboard" ? DASHBOARD_OPENED_STORAGE_KEY : REPORT_OPENED_STORAGE_KEY;
}

export function readLocalOpenedMap(kind: BuilderOpenKind): Record<string, string> {
  return readLocalMap(localOpenedStorageKey(kind));
}

export function markOpenedLocal(kind: BuilderOpenKind, id: string, openedAt?: string): string | null {
  if (typeof window === "undefined" || !id) return null;
  const at = openedAt || new Date().toISOString();
  const map = readLocalOpenedMap(kind);
  map[id] = at;
  writeLocalMap(localOpenedStorageKey(kind), map);
  return at;
}

export function localOpenedAt(kind: BuilderOpenKind, id: string): string | null {
  return readLocalOpenedMap(kind)[id] || null;
}

export function postOpened(kind: BuilderOpenKind, itemId: string, openedAt?: string) {
  if (typeof window === "undefined" || !itemId) return;
  try {
    const url = kind === "dashboard" ? DASHBOARD_BUILDER_LAST_OPENED_PATH : "/api/builder/opens";
    const body: Record<string, string> =
      kind === "dashboard" ? { dashboardId: itemId } : { kind: kind, itemId: itemId };
    if (openedAt) body.openedAt = openedAt;
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(function () {
      /* offline / demo: localStorage still has the stamp */
    });
  } catch {
    /* ignore */
  }
}

function mergeOpenedMap(into: Record<string, string>, extra: Record<string, string>) {
  const ids = Object.keys(extra);
  for (let i = 0; i < ids.length; i++) {
    const prev = into[ids[i]];
    if (!prev || prev < extra[ids[i]]) into[ids[i]] = extra[ids[i]];
  }
}

function readLegacyDashboardOpenedMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (let i = 0; i < LEGACY_DASHBOARD_OPENED_KEYS.length; i++) {
    mergeOpenedMap(map, readLocalMap(LEGACY_DASHBOARD_OPENED_KEYS[i]));
  }
  return map;
}

export function localOpenedImportItems(kind: BuilderOpenKind): BuilderOpenRow[] {
  const map = readLocalOpenedMap(kind);
  if (kind === "dashboard") mergeOpenedMap(map, readLegacyDashboardOpenedMap());
  const ids = Object.keys(map);
  const out: BuilderOpenRow[] = [];
  for (let i = 0; i < ids.length; i++) {
    out.push({ kind: kind, itemId: ids[i], openedAt: map[ids[i]] });
  }
  return out;
}

/** Coder 5: call once on builder list mount to fall forward from localStorage. */
export async function importLocalOpens(kind?: BuilderOpenKind): Promise<number> {
  if (typeof window === "undefined") return 0;
  const items = kind
    ? localOpenedImportItems(kind)
    : localOpenedImportItems("dashboard").concat(localOpenedImportItems("report"));
  if (!items.length) return 0;
  try {
    const res = await fetch("/api/builder/opens/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: items }),
    });
    const data = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) return 0;
    return Array.isArray(data.opens) ? data.opens.length : items.length;
  } catch {
    return 0;
  }
}
