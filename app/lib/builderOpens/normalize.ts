import { isUuid } from "../dashboards/ids";
import {
  BUILDER_OPEN_KINDS,
  type BuilderOpenKind,
  type BuilderOpenMap,
  type BuilderOpenRow,
} from "./types";

export function normalizeOpenKind(value: unknown): BuilderOpenKind | null {
  const raw = String(value || "")
    .trim()
    .toLowerCase();
  for (let i = 0; i < BUILDER_OPEN_KINDS.length; i++) {
    if (BUILDER_OPEN_KINDS[i] === raw) return BUILDER_OPEN_KINDS[i];
  }
  return null;
}

export function requireOpenKind(value: unknown): BuilderOpenKind {
  const kind = normalizeOpenKind(value);
  if (!kind) throw new Error("kind must be dashboard or report");
  return kind;
}

export function requireItemId(value: unknown): string {
  const id = String(value || "").trim();
  if (!isUuid(id)) throw new Error("itemId must be a dashboard or report id");
  return id;
}

export function normalizeOpenedAt(value: unknown, fallback = new Date().toISOString()): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return fallback;
  return d.toISOString();
}

export function parseOpenedMap(raw: unknown): BuilderOpenMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const keys = Object.keys(src);
  const out: BuilderOpenMap = {};
  for (let i = 0; i < keys.length; i++) {
    const id = String(keys[i] || "").trim();
    if (!isUuid(id)) continue;
    const openedAt = normalizeOpenedAt(src[keys[i]], "");
    if (!openedAt) continue;
    out[id] = openedAt;
  }
  return out;
}

export function parseOpenedImportItems(raw: unknown, fallbackKind?: unknown): BuilderOpenRow[] {
  const kindHint = fallbackKind != null ? normalizeOpenKind(fallbackKind) : null;
  const rows = Array.isArray(raw) ? raw : [];
  const out: BuilderOpenRow[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== "object") continue;
    const rec = row as { kind?: unknown; itemId?: unknown; item_id?: unknown; openedAt?: unknown; opened_at?: unknown };
    const kind = normalizeOpenKind(rec.kind) || kindHint;
    const itemId = String(rec.itemId || rec.item_id || "").trim();
    if (!kind || !isUuid(itemId)) continue;
    const key = kind + ":" + itemId;
    if (seen[key]) continue;
    seen[key] = true;
    out.push({
      kind: kind,
      itemId: itemId,
      openedAt: normalizeOpenedAt(rec.openedAt != null ? rec.openedAt : rec.opened_at),
    });
  }
  return out;
}

export function openedSortKey(openedAt: string | null | undefined, updatedAt: string): string {
  return String(openedAt || updatedAt || "");
}

export function compareOpenedKeys(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? 1 : -1;
}

export function compareLastOpenedAt(
  aOpened: string | null | undefined,
  aUpdated: string,
  bOpened: string | null | undefined,
  bUpdated: string
): number {
  return compareOpenedKeys(openedSortKey(aOpened, aUpdated), openedSortKey(bOpened, bUpdated));
}

export function sortByLastOpened<T extends { lastOpenedAt?: string | null; updatedAt: string }>(rows: T[]): T[] {
  return rows.slice().sort(function (a, b) {
    return compareLastOpenedAt(a.lastOpenedAt, a.updatedAt, b.lastOpenedAt, b.updatedAt);
  });
}
