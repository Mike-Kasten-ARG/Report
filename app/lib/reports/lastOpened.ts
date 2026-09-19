import { compareLastOpenedAt } from "../builderOpens/normalize";
import {
  DASHBOARD_OPENED_STORAGE_KEY,
  REPORT_OPENED_STORAGE_KEY,
} from "../builderOpens/types";
import { localOpenedAt, markOpenedLocal, postOpened } from "../builderOpens/client";

const KEY = REPORT_OPENED_STORAGE_KEY;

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
  postOpened("report", id);
}

export function markDashboardOpened(id: string) {
  markOpenedLocal("dashboard", id);
  postOpened("dashboard", id);
}

export function reportOpenedAt(id: string): string | null {
  const value = readMap()[id];
  return value || localOpenedAt("report", id);
}

export function dashboardOpenedAt(id: string): string | null {
  return localOpenedAt("dashboard", id);
}

export function compareLastOpened(
  aId: string,
  aUpdated: string,
  bId: string,
  bUpdated: string,
  aOpened?: string | null,
  bOpened?: string | null
): number {
  const aOpen = aOpened || reportOpenedAt(aId);
  const bOpen = bOpened || reportOpenedAt(bId);
  return compareLastOpenedAt(aOpen, aUpdated, bOpen, bUpdated);
}

export { DASHBOARD_OPENED_STORAGE_KEY, REPORT_OPENED_STORAGE_KEY, compareLastOpenedAt };
export { sortByLastOpened } from "../builderOpens/normalize";
