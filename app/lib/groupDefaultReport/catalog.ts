/**
 * Pure catalog + resolve for per-group default reports.
 * Client-safe: no DB. group_key = NAV_SECTIONS.id; report_key = path after the section prefix.
 */

import type { HomeTile } from "../nav/home";
import {
  NAV_SECTIONS,
  canAccessTab,
  tabIdForPagePath,
  type NavSection,
  type TabAccess,
} from "../nav/tabs";

export const GROUP_DEFAULT_REPORT_API_PATH = "/api/nav/group-default-report";
export const GROUP_DEFAULT_REPORT_CHANGED_EVENT = "mcubed:group-default-report";
export const SET_AS_DEFAULT_LABEL = "Set as default for this group";
export const DEFAULT_FOR_GROUP_LABEL = "Default for this group";
export const CLEAR_GROUP_DEFAULT_LABEL = "Clear default";

const GROUP_KEY_RE = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const REPORT_KEY_RE = /^[a-z0-9][a-z0-9_./-]{0,159}$/i;

export type GroupReport = {
  groupKey: string;
  reportKey: string;
  href: string;
  name: string;
};

export type GroupDefaultDecision = {
  href: string;
  reportKey: string | null;
  stale: boolean;
  firstReportKey: string | null;
};

export type GroupDefaultPref = {
  groupKey: string;
  reportKey: string;
  updatedAt: string;
};

export function isGroupKey(value: unknown): boolean {
  return GROUP_KEY_RE.test(String(value || "").trim());
}

export function isReportKey(value: unknown): boolean {
  return REPORT_KEY_RE.test(String(value || "").trim());
}

export function navGroupSection(groupKey: string): NavSection | null {
  const key = String(groupKey || "").trim();
  if (!key) return null;
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    if (NAV_SECTIONS[i].id === key) return NAV_SECTIONS[i];
  }
  return null;
}

function reportKeyForHref(section: NavSection, href: string): string {
  const path = String(href || "").split("?")[0];
  let best = "";
  for (let i = 0; i < section.pathPrefixes.length; i++) {
    const prefix = section.pathPrefixes[i];
    if (path === prefix || path.startsWith(prefix + "/")) {
      if (prefix.length > best.length) best = prefix;
    }
  }
  if (!best) return path.replace(/^\//, "") || section.id;
  if (path === best) return best.replace(/^\//, "") || section.id;
  return path.slice(best.length + 1);
}

export function reportsInGroup(groupKey: string): GroupReport[] {
  const section = navGroupSection(groupKey);
  if (!section) return [];
  if (section.subtabs.length) {
    const out: GroupReport[] = [];
    for (let i = 0; i < section.subtabs.length; i++) {
      const tab = section.subtabs[i];
      out.push({
        groupKey: section.id,
        reportKey: reportKeyForHref(section, tab.path),
        href: tab.path,
        name: tab.name,
      });
    }
    return out;
  }
  return [
    {
      groupKey: section.id,
      reportKey: reportKeyForHref(section, section.href),
      href: section.href,
      name: section.name,
    },
  ];
}

export function firstReportInGroup(groupKey: string): GroupReport | null {
  const rows = reportsInGroup(groupKey);
  return rows.length ? rows[0] : null;
}

export function allowedReportsForUser(groupKey: string, access: TabAccess): GroupReport[] {
  if (!canAccessTab(access, groupKey)) return [];
  return reportsInGroup(groupKey);
}

export function findReport(reports: GroupReport[], reportKey: string): GroupReport | null {
  const key = String(reportKey || "").trim();
  if (!key) return null;
  for (let i = 0; i < reports.length; i++) {
    if (reports[i].reportKey === key) return reports[i];
  }
  return null;
}

export function groupHasChoices(groupKey: string): boolean {
  return reportsInGroup(groupKey).length > 1;
}

export function groupReportFromPath(pathname: string): GroupReport | null {
  const path = String(pathname || "").split("?")[0];
  const groupKey = tabIdForPagePath(path);
  if (!groupKey) return null;
  const reports = reportsInGroup(groupKey);
  let best: GroupReport | null = null;
  for (let i = 0; i < reports.length; i++) {
    const row = reports[i];
    if (path === row.href || path.startsWith(row.href + "/")) {
      if (!best || row.href.length > best.href.length) best = row;
    }
  }
  return best;
}

/**
 * Pure landing decision for a group click.
 * Missing / unknown / disallowed stored keys fall back to the first allowed report.
 */
export function resolveGroupDefault(opts: {
  groupKey: string;
  storedReportKey: string | null;
  access: TabAccess;
}): GroupDefaultDecision {
  const allowed = allowedReportsForUser(opts.groupKey, opts.access);
  const first = allowed.length ? allowed[0] : null;
  if (!first) {
    return { href: "/no-access", reportKey: null, stale: false, firstReportKey: null };
  }
  const stored = String(opts.storedReportKey || "").trim();
  if (!stored) {
    return {
      href: first.href,
      reportKey: null,
      stale: false,
      firstReportKey: first.reportKey,
    };
  }
  const match = findReport(allowed, stored);
  if (!match) {
    return {
      href: first.href,
      reportKey: null,
      stale: true,
      firstReportKey: first.reportKey,
    };
  }
  return {
    href: match.href,
    reportKey: match.reportKey,
    stale: false,
    firstReportKey: first.reportKey,
  };
}

export function applyGroupDefaultHrefs<T extends { id: string; href: string }>(
  tiles: T[],
  hrefByGroup: Record<string, string>
): T[] {
  const out: T[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const href = hrefByGroup[tile.id];
    out.push(href ? Object.assign({}, tile, { href: href }) : tile);
  }
  return out;
}

export function hrefMapFromDefaults(
  defaults: Array<{ groupKey: string; href: string }>
): Record<string, string> {
  const map: Record<string, string> = {};
  for (let i = 0; i < defaults.length; i++) {
    const row = defaults[i];
    if (row.groupKey && row.href) map[row.groupKey] = row.href;
  }
  return map;
}

export type { HomeTile };
