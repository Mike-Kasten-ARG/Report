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
  salesmanDisplay?: string;
  salesmanAllLabel?: string;
  branch: string;
  productLines: string[];
  priceGroups: string[];
  /** Purchasing KPI window is MTD when year is unset; other dashes keep Last 3 years. */
  pathname?: string;
};

export function isPurchasingDashPath(pathname?: string) {
  const p = String(pathname || "");
  return p === "/purchasing-dash" || p.indexOf("/purchasing-dash/") === 0;
}

/** Idle Year chip / dropdown copy. Purchasing rollups are MTD, not Last 3 years. */
export function sidebarYearIdleChip(pathname?: string) {
  if (isPurchasingDashPath(pathname)) {
    return { value: "MTD", compact: "MTD", option: "MTD" };
  }
  return { value: "Last 3 years", compact: "3yr", option: "Last 3 years" };
}

export const SIDEBAR_FILTER_PARAM_KEYS = [
  "year",
  "month",
  "salesman",
  "branch",
  "productLine",
  "priceGroup",
  "line",
  "product",
  "prod",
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

export type SidebarFilterChipId =
  | "tenant"
  | "year"
  | "month"
  | "salesman"
  | "branch"
  | "productLine"
  | "priceGroup";

export type SidebarFilterChip = {
  id: SidebarFilterChipId;
  label: string;
  value: string;
  compact: string;
  active: boolean;
};

function clipChip(value: string, max: number): string {
  const text = String(value || "").trim();
  if (text.length <= max) return text;
  return text.slice(0, Math.max(1, max - 1)) + "…";
}

function monthChip(month: string): string {
  if (!month || month === "all") return "";
  const idx = Number(month);
  return MONTH_SHORT[idx] || month;
}

/** Always-on chips: tenant, year, salesman, branch. Extras only when set. */
export function sidebarFilterChips(filters: SidebarFilterSnapshot): SidebarFilterChip[] {
  const yearActive = !!(filters.year && filters.year !== "all");
  const monthActive = !!(filters.month && filters.month !== "all");
  const salesmanActive = !!(filters.salesman && filters.salesman !== "all");
  const branchActive = !!(filters.branch && filters.branch !== "all");
  const tenant = String(filters.tenantLabel || "").trim();
  const chips: SidebarFilterChip[] = [];
  if (tenant) {
    chips.push({
      id: "tenant",
      label: "Company",
      value: tenant,
      compact: clipChip(tenant, 8),
      active: false,
    });
  }
  const yearIdle = sidebarYearIdleChip(filters.pathname);
  chips.push({
    id: "year",
    label: "Year",
    value: yearActive ? filters.year : yearIdle.value,
    compact: yearActive ? filters.year : yearIdle.compact,
    active: yearActive,
  });
  if (monthActive) {
    const label = monthChip(filters.month);
    chips.push({
      id: "month",
      label: "Month",
      value: label,
      compact: label,
      active: true,
    });
  }
  const salesmanAll = String(filters.salesmanAllLabel || "All").trim() || "All";
  const salesmanValue = salesmanActive
    ? String(filters.salesmanDisplay || filters.salesman)
    : salesmanAll;
  chips.push({
    id: "salesman",
    label: "Salesperson",
    value: salesmanValue,
    compact: salesmanActive ? clipChip(salesmanValue, 8) : salesmanAll === "All mine" ? "Mine" : "All",
    active: salesmanActive,
  });
  chips.push({
    id: "branch",
    label: "Branch",
    value: branchActive ? filters.branch : "All branches",
    compact: branchActive ? clipChip(filters.branch, 8) : "All br",
    active: branchActive,
  });
  if (filters.productLines.length === 1) {
    chips.push({
      id: "productLine",
      label: "Product line",
      value: filters.productLines[0],
      compact: clipChip(filters.productLines[0], 8),
      active: true,
    });
  } else if (filters.productLines.length > 1) {
    chips.push({
      id: "productLine",
      label: "Product line",
      value: filters.productLines.length + " lines",
      compact: filters.productLines.length + " lines",
      active: true,
    });
  }
  if (filters.priceGroups.length === 1) {
    chips.push({
      id: "priceGroup",
      label: "Price group",
      value: filters.priceGroups[0],
      compact: clipChip(filters.priceGroups[0], 8),
      active: true,
    });
  } else if (filters.priceGroups.length > 1) {
    chips.push({
      id: "priceGroup",
      label: "Price group",
      value: filters.priceGroups.length + " groups",
      compact: filters.priceGroups.length + " groups",
      active: true,
    });
  }
  return chips;
}

export function sidebarFilterSummary(filters: SidebarFilterSnapshot): string {
  const chips = sidebarFilterChips(filters);
  const parts: string[] = [];
  let pendingYear = "";
  for (let i = 0; i < chips.length; i++) {
    const chip = chips[i];
    if (chip.id === "year") {
      pendingYear = chip.compact;
      continue;
    }
    if (chip.id === "month" && pendingYear && pendingYear !== "3yr" && pendingYear !== "MTD") {
      parts.push(chip.compact + " " + pendingYear);
      pendingYear = "";
      continue;
    }
    if (pendingYear) {
      parts.push(pendingYear);
      pendingYear = "";
    }
    parts.push(chip.compact);
  }
  if (pendingYear) parts.push(pendingYear);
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

/** Copy active sidebar filters onto a path so home tiles keep the login year. */
export function hrefWithSidebarFilters(
  href: string,
  searchParams: { get(name: string): string | null } | null
) {
  const raw = String(href || "");
  const qIndex = raw.indexOf("?");
  const path = qIndex >= 0 ? raw.slice(0, qIndex) : raw;
  const params = new URLSearchParams(qIndex >= 0 ? raw.slice(qIndex + 1) : "");
  for (let i = 0; i < SIDEBAR_FILTER_PARAM_KEYS.length; i++) {
    const key = SIDEBAR_FILTER_PARAM_KEYS[i];
    if (params.has(key)) continue;
    const value = searchParams ? searchParams.get(key) : null;
    if (value && value !== "all") params.set(key, value);
  }
  const qs = params.toString();
  return qs ? (path || "/") + "?" + qs : path || "/";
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
