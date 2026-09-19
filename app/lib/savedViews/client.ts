import { tableViewsStorageKey } from "./normalize";
import type { SavedTableViewPayload, SavedTableViewRow } from "./types";

export function readLocalSavedViews(viewId: string): SavedTableViewPayload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(tableViewsStorageKey(viewId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function fetchSavedViews(viewId: string): Promise<SavedTableViewRow[]> {
  const res = await fetch("/api/table-views?viewId=" + encodeURIComponent(viewId));
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok) throw new Error((data && data.error) || "Failed to load saved views");
  return Array.isArray(data.views) ? data.views : [];
}

export async function createSavedViewRemote(
  viewId: string,
  view: SavedTableViewPayload
): Promise<SavedTableViewRow> {
  const res = await fetch("/api/table-views", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.assign({ viewId: viewId }, view)),
  });
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok || !data.view) throw new Error((data && data.error) || "Failed to save view");
  return data.view as SavedTableViewRow;
}

export async function updateSavedViewRemote(
  id: string,
  patch: Partial<SavedTableViewPayload>
): Promise<SavedTableViewRow> {
  const res = await fetch("/api/table-views/" + encodeURIComponent(id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok || !data.view) throw new Error((data && data.error) || "Failed to update view");
  return data.view as SavedTableViewRow;
}

export async function deleteSavedViewRemote(id: string): Promise<void> {
  const res = await fetch("/api/table-views/" + encodeURIComponent(id), { method: "DELETE" });
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok) throw new Error((data && data.error) || "Failed to delete view");
}

/** Fall forward: if the server is empty, POST any localStorage views for this table. */
export async function importLocalSavedViews(viewId: string): Promise<SavedTableViewRow[]> {
  const local = readLocalSavedViews(viewId);
  if (!local.length) return fetchSavedViews(viewId);
  const res = await fetch("/api/table-views/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ viewId: viewId, views: local }),
  });
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok) return fetchSavedViews(viewId);
  return Array.isArray(data.views) ? data.views : [];
}

/**
 * Coder 5 glue: load server views, then fall forward from mcubed.table-views.v1.* if needed.
 * Safe to call from DataTable; keeps localStorage as a cache.
 */
export async function loadSavedViewsWithFallback(viewId: string): Promise<SavedTableViewRow[]> {
  try {
    const remote = await fetchSavedViews(viewId);
    if (remote.length) return remote;
    return await importLocalSavedViews(viewId);
  } catch {
    const local = readLocalSavedViews(viewId);
    return local.map(function (row, i) {
      return Object.assign(
        {
          id: "local-" + i,
          viewId: viewId,
          createdAt: "",
          updatedAt: "",
        },
        row
      );
    });
  }
}
