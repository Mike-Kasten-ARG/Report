export const SIDEBAR_FILTERS_OPEN_KEY = "mcubed.sidebar.filtersOpen";

const MONTH_SHORT = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export type SidebarFilterSnapshot = {
  /** Display-only (session tenant). Not a URL param and not counted as "active". */
  tenantLabel?: string;
  year: string;
  month: string;
  salesman: string;
  branch: string;
  productLines: string[];
  priceGroups: string[];
};

export const SIDEBAR_FILTER_PARAM_KEYS = [
  "year",
  "month",
  "salesman",
  "branch",
  "productLine",
  "priceGroup",
  "line",
] as const;

export function countActiveSidebarFilters(filters: SidebarFilterSnapshot): number {
  let n = 0;
  if (filters.year && filters.year !== "all") n += 1;
  if (filters.month && filters.month !== "all") n += 1;
  if (filters.salesman && filters.salesman !== "all") n += 1;
  if (filters.branch && filters.branch !== "all") n += 1;
  n += filters.productLines.length;
  n += filters.priceGroups.length;
  return n;
}

export function sidebarFilterSummary(filters: SidebarFilterSnapshot): string {
  const parts: string[] = [];
  if (filters.tenantLabel) parts.push(filters.tenantLabel);
  if (filters.year && filters.year !== "all") parts.push(filters.year);
  if (filters.month && filters.month !== "all") {
    const idx = Number(filters.month);
    parts.push(MONTH_SHORT[idx] || filters.month);
  }
  if (filters.salesman && filters.salesman !== "all") parts.push(filters.salesman);
  if (filters.branch && filters.branch !== "all") parts.push(filters.branch);
  if (filters.productLines.length === 1) parts.push(filters.productLines[0]);
  else if (filters.productLines.length > 1) parts.push(filters.productLines.length + " lines");
  if (filters.priceGroups.length === 1) parts.push(filters.priceGroups[0]);
  else if (filters.priceGroups.length > 1) parts.push(filters.priceGroups.length + " groups");
  return parts.join(" · ");
}

export function readSidebarFiltersOpen(): boolean {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    return storage.getItem(SIDEBAR_FILTERS_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeSidebarFiltersOpen(open: boolean) {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    storage.setItem(SIDEBAR_FILTERS_OPEN_KEY, open ? "1" : "0");
  } catch {
    /* ignore quota / private mode */
  }
}

export function stripSidebarFilterParams(params: URLSearchParams) {
  for (let i = 0; i < SIDEBAR_FILTER_PARAM_KEYS.length; i++) {
    params.delete(SIDEBAR_FILTER_PARAM_KEYS[i]);
  }
  return params;
}

export type NavMatchSection = {
  name: string;
  subtabs: { name: string }[];
};

export function navQueryNeedle(query: string): string {
  return String(query || "").trim().toLowerCase();
}

export function navSectionMatches(section: NavMatchSection, query: string): boolean {
  const needle = navQueryNeedle(query);
  if (!needle) return true;
  if (section.name.toLowerCase().indexOf(needle) >= 0) return true;
  for (let i = 0; i < section.subtabs.length; i++) {
    if (section.subtabs[i].name.toLowerCase().indexOf(needle) >= 0) return true;
  }
  return false;
}

export function navSubtabActive(pathname: string, tabPath: string, siblingPaths: string[]): boolean {
  const path = pathname || "/";
  if (path === tabPath) return true;
  if (!path.startsWith(tabPath + "/")) return false;
  for (let i = 0; i < siblingPaths.length; i++) {
    const other = siblingPaths[i];
    if (!other || other === tabPath) continue;
    if (other.length > tabPath.length && (path === other || path.startsWith(other + "/"))) return false;
  }
  return true;
}

export function matchingNavSubtabs<T extends { name: string }>(section: { name: string; subtabs: T[] }, query: string): T[] {
  const needle = navQueryNeedle(query);
  if (!needle) return section.subtabs;
  if (section.name.toLowerCase().indexOf(needle) >= 0) return section.subtabs;
  const out: T[] = [];
  for (let i = 0; i < section.subtabs.length; i++) {
    if (section.subtabs[i].name.toLowerCase().indexOf(needle) >= 0) out.push(section.subtabs[i]);
  }
  return out;
}

export function homeNavMatches(query: string): boolean {
  const needle = navQueryNeedle(query);
  if (!needle) return true;
  return "home".indexOf(needle) >= 0;
}
