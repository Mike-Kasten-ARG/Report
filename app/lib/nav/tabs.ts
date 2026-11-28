/**
 * Single source of truth for main-tab ids.
 * Keys match live sidebar sections (path prefixes), not a parallel taxonomy.
 * Array order drives the left sidebar and homepage command-center tiles;
 * each surface still filters with canAccessTab (per-tab User Master grants).
 * Ask Mike is sidebar chrome (not a nav row) but is still a grantable permission.
 */

import type { IconName } from "../icons";
import { isPublicLegalPath } from "../legal/publicPaths";
import { mikes360HomeHref, mikes360NavSubtabs } from "../mikes360/catalog";

export type NavSubtab = { name: string; path: string };

export type NavSection = {
  id: string;
  name: string;
  /** User Master label when the sidebar row is a child of a group. */
  grantName?: string;
  /**
   * User Master grant id when this row is a category under another grantable tab.
   * What If Invoice / Open Orders / Returns / GL / AR / AP / Inventory / Operations / Purchasing share "what-if".
   */
  grantOf?: string;
  icon: IconName;
  path?: string;
  href: string;
  masterOnly?: boolean;
  /** Visible to every tenant session; not a User Master grantable checkbox. */
  tenantAlways?: boolean;
  disabled?: boolean;
  pathPrefixes: string[];
  apiPrefixes: string[];
  subtabs: NavSubtab[];
};

export type GrantableTab = { id: string; name: string };

export const ASK_MIKE_TAB_ID = "ask-mike";

export const ASK_MIKE_TAB: GrantableTab = { id: ASK_MIKE_TAB_ID, name: "Ask Mike" };

export const MASTER_SETTINGS_TAB_ID = "master-settings";

export const SETTINGS_TAB_ID = "settings";

export const MIKES_360_TAB_ID = "mikes-360";

export const MIKES_REPORT_BUILDER_TAB_ID = "mikes-report-builder";

/** Parent grantable id for the Mike's Builder family. Same value as the shipped report-builder permission — do not rename. */
export const MIKES_BUILDER_TAB_ID = MIKES_REPORT_BUILDER_TAB_ID;

export const MIKES_BUILDER_REPORT_SUBTAB: NavSubtab = {
  name: "Report Builder",
  path: "/mikes-report-builder",
};

export const MIKES_BUILDER_DASHBOARD_SUBTAB: NavSubtab = {
  name: "Dashboard Builder",
  path: "/mikes-builder/dashboards",
};

/** Append later siblings here. Do not add a new top-level NAV_SECTIONS row. */
export const MIKES_BUILDER_SUBTABS: NavSubtab[] = [
  MIKES_BUILDER_REPORT_SUBTAB,
  MIKES_BUILDER_DASHBOARD_SUBTAB,
];

function mikesBuilderPathPrefixes() {
  const out: string[] = [];
  for (let i = 0; i < MIKES_BUILDER_SUBTABS.length; i++) {
    out.push(MIKES_BUILDER_SUBTABS[i].path);
  }
  return out;
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "executive-overview",
    name: "Briefings",
    grantName: "Morning Brief",
    icon: "coffee",
    href: "/executive-overview",
    pathPrefixes: ["/executive-overview"],
    apiPrefixes: ["/api/executive-overview"],
    subtabs: [
      { name: "Morning Brief", path: "/executive-overview" },
      { name: "Custom Brief", path: "/executive-overview/custom" },
    ],
  },
  {
    id: "invoice-dash",
    name: "Invoice Dashboard",
    icon: "file-text",
    href: "/invoice-dash/overview",
    pathPrefixes: ["/invoice-dash"],
    apiPrefixes: [
      "/api/kpis",
      "/api/sales",
      "/api/monthly-revenue",
      "/api/top-customers",
      "/api/top-products",
      "/api/geography",
      "/api/trends",
      "/api/invoice",
      "/api/shipvia",
      "/api/products",
      "/api/orders",
      "/api/vendors",
    ],
    subtabs: [
      { name: "Overview", path: "/invoice-dash/overview" },
      { name: "Detail", path: "/invoice-dash/detail" },
      { name: "Margin Report", path: "/invoice-dash/margin" },
      { name: "Trends", path: "/invoice-dash/trends" },
      { name: "Seasonal No-Show", path: "/invoice-dash/seasonal-no-show" },
      { name: "Variance", path: "/invoice-dash/variance" },
      { name: "Top Products/Customers", path: "/invoice-dash/top-products" },
      { name: "Bottom Products/Customers", path: "/invoice-dash/bottom-products" },
      { name: "State Breakdown", path: "/invoice-dash/state-breakdown" },
      { name: "Ship Via", path: "/invoice-dash/ship-via" },
      { name: "Freight", path: "/invoice-dash/freight" },
      { name: "Margin Leak", path: "/invoice-dash/margin-leak" },
      { name: "Voided Orders", path: "/invoice-dash/voided" },
      { name: "Writer / Salesman", path: "/invoice-dash/writers" },
    ],
  },
  {
    id: "what-if",
    name: "Prompts",
    grantName: "What If",
    icon: "sparkles",
    path: "/what-if",
    href: "/what-if",
    pathPrefixes: ["/what-if"],
    apiPrefixes: [
      "/api/what-if",
      "/api/kpis",
      "/api/sales",
      "/api/monthly-revenue",
      "/api/top-customers",
      "/api/top-products",
      "/api/geography",
      "/api/trends",
      "/api/invoice",
      "/api/shipvia",
      "/api/products",
      "/api/orders",
      "/api/vendors",
      "/api/open-orders",
      "/api/quotes",
      "/api/returns",
      "/api/gl",
      "/api/ar",
      "/api/ap",
      "/api/inventory",
      "/api/ops",
      "/api/purchasing",
    ],
    subtabs: [],
  },
  {
    id: "what-if-invoice",
    name: "Invoice",
    grantOf: "what-if",
    icon: "file-text",
    href: "/what-if/invoice",
    pathPrefixes: ["/what-if/invoice"],
    apiPrefixes: [],
    subtabs: [
      { name: "Prompts", path: "/what-if/invoice" },
      { name: "Overview", path: "/what-if/invoice/overview" },
      { name: "Detail", path: "/what-if/invoice/detail" },
      { name: "Margin Report", path: "/what-if/invoice/margin" },
      { name: "Trends", path: "/what-if/invoice/trends" },
      { name: "Seasonal No-Show", path: "/what-if/invoice/seasonal-no-show" },
      { name: "Variance", path: "/what-if/invoice/variance" },
      { name: "Top Products/Customers", path: "/what-if/invoice/top-products" },
      { name: "Bottom Products/Customers", path: "/what-if/invoice/bottom-products" },
      { name: "State Breakdown", path: "/what-if/invoice/state-breakdown" },
      { name: "Ship Via", path: "/what-if/invoice/ship-via" },
      { name: "Freight", path: "/what-if/invoice/freight" },
      { name: "Margin Leak", path: "/what-if/invoice/margin-leak" },
      { name: "Voided Orders", path: "/what-if/invoice/voided" },
      { name: "Writer / Salesman", path: "/what-if/invoice/writers" },
    ],
  },
  {
    id: "what-if-open-orders",
    name: "Open Orders",
    grantOf: "what-if",
    icon: "clipboard-list",
    href: "/what-if/open-orders",
    pathPrefixes: ["/what-if/open-orders"],
    apiPrefixes: [],
    subtabs: [
      { name: "Prompts", path: "/what-if/open-orders" },
      { name: "Orders", path: "/what-if/open-orders/orders" },
      { name: "Backorder Report", path: "/what-if/open-orders/backorders" },
      { name: "Quotes", path: "/what-if/open-orders/quotes" },
      { name: "Customer Breakdown", path: "/what-if/open-orders/customer-breakdown" },
    ],
  },
  {
    id: "what-if-returns",
    name: "Returns",
    grantOf: "what-if",
    icon: "undo-2",
    href: "/what-if/returns",
    pathPrefixes: ["/what-if/returns"],
    apiPrefixes: [],
    subtabs: [
      { name: "Prompts", path: "/what-if/returns" },
      { name: "Overview", path: "/what-if/returns/overview" },
      { name: "Lines", path: "/what-if/returns/lines" },
      { name: "Customers", path: "/what-if/returns/customers" },
      { name: "Products", path: "/what-if/returns/products" },
    ],
  },
  {
    id: "what-if-gl",
    name: "GL",
    grantOf: "what-if",
    icon: "bar-chart-3",
    href: "/what-if/gl",
    pathPrefixes: ["/what-if/gl"],
    apiPrefixes: [],
    subtabs: [
      { name: "Prompts", path: "/what-if/gl" },
      { name: "Overview", path: "/what-if/gl/overview" },
      { name: "P&L", path: "/what-if/gl/statements/pl" },
      { name: "Balance Sheet", path: "/what-if/gl/statements/bs" },
      { name: "Cash Flow", path: "/what-if/gl/cash-flow" },
      { name: "Financial Ratios", path: "/what-if/gl/ratios" },
    ],
  },
  {
    id: "what-if-ar",
    name: "AR",
    grantOf: "what-if",
    icon: "banknote",
    href: "/what-if/ar",
    pathPrefixes: ["/what-if/ar"],
    apiPrefixes: [],
    subtabs: [
      { name: "Prompts", path: "/what-if/ar" },
      { name: "AR Open Invoices", path: "/what-if/ar/open" },
      { name: "AR Paid Invoices", path: "/what-if/ar/paid" },
    ],
  },
  {
    id: "what-if-ap",
    name: "AP",
    grantOf: "what-if",
    icon: "receipt",
    href: "/what-if/ap",
    pathPrefixes: ["/what-if/ap"],
    apiPrefixes: [],
    subtabs: [
      { name: "Prompts", path: "/what-if/ap" },
      { name: "AP Open Invoices", path: "/what-if/ap/open" },
      { name: "AP Payments", path: "/what-if/ap/payments" },
    ],
  },
  {
    id: "what-if-inventory",
    name: "Inventory",
    grantOf: "what-if",
    icon: "package",
    href: "/what-if/inventory",
    pathPrefixes: ["/what-if/inventory"],
    apiPrefixes: [],
    subtabs: [
      { name: "Prompts", path: "/what-if/inventory" },
      { name: "Overview", path: "/what-if/inventory/overview" },
      { name: "Value", path: "/what-if/inventory/value" },
      { name: "GMROI / Turns", path: "/what-if/inventory/gmroi" },
      { name: "Inventory Shorts", path: "/what-if/inventory/shorts" },
    ],
  },
  {
    id: "what-if-operations",
    name: "Operations",
    grantOf: "what-if",
    icon: "factory",
    href: "/what-if/operations",
    pathPrefixes: ["/what-if/operations"],
    apiPrefixes: [],
    subtabs: [
      { name: "Prompts", path: "/what-if/operations" },
      { name: "Overview", path: "/what-if/operations/overview" },
      { name: "Backorders", path: "/what-if/operations/backorders" },
      { name: "Writers", path: "/what-if/operations/writers" },
      { name: "Cycle Times", path: "/what-if/operations/cycle-times" },
      { name: "Warehouse", path: "/what-if/operations/warehouse" },
    ],
  },
  {
    id: "what-if-purchasing",
    name: "Purchasing",
    grantOf: "what-if",
    icon: "shopping-cart",
    href: "/what-if/purchasing",
    pathPrefixes: ["/what-if/purchasing"],
    apiPrefixes: [],
    subtabs: [
      { name: "Prompts", path: "/what-if/purchasing" },
      { name: "Overview", path: "/what-if/purchasing/overview" },
      { name: "Open POs", path: "/what-if/purchasing/open-pos" },
      { name: "Receipts", path: "/what-if/purchasing/receipts" },
      { name: "Vendors", path: "/what-if/purchasing/vendors" },
      { name: "Late Inbound", path: "/what-if/purchasing/late-inbound" },
    ],
  },
  {
    id: "returns-dash",
    name: "Returns Dashboard",
    icon: "undo-2",
    href: "/returns-dash/overview",
    pathPrefixes: ["/returns-dash"],
    apiPrefixes: ["/api/returns"],
    subtabs: [
      { name: "Overview", path: "/returns-dash/overview" },
      { name: "Lines", path: "/returns-dash/lines" },
      { name: "Customers", path: "/returns-dash/customers" },
      { name: "Products", path: "/returns-dash/products" },
    ],
  },
  {
    id: "gl-dash",
    name: "GL Dashboard",
    icon: "bar-chart-3",
    href: "/gl-dash/overview",
    pathPrefixes: ["/gl-dash"],
    apiPrefixes: ["/api/gl"],
    subtabs: [
      { name: "Overview", path: "/gl-dash/overview" },
      { name: "P&L", path: "/gl-dash/statements/pl" },
      { name: "Balance Sheet", path: "/gl-dash/statements/bs" },
      { name: "Cash Flow", path: "/gl-dash/cash-flow" },
      { name: "Statement Builder", path: "/gl-dash/statements/builder" },
      { name: "Mapping", path: "/gl-dash/statements/mapping" },
      { name: "Financial Reports", path: "/gl-dash/financial-reporting" },
      { name: "Budget Dashboard", path: "/gl-dash/budgets/dashboard" },
      { name: "Budgets", path: "/gl-dash/budgets" },
      { name: "Raw Data", path: "/gl-dash/raw" },
      { name: "Financial Ratios", path: "/gl-dash/ratios" },
    ],
  },
  {
    id: "ar-ap-dash",
    name: "AR/AP Dashboard",
    icon: "banknote",
    href: "/ar-ap-dash/open",
    pathPrefixes: ["/ar-ap-dash"],
    apiPrefixes: ["/api/ar", "/api/ap"],
    subtabs: [
      { name: "AR Open Invoices", path: "/ar-ap-dash/open" },
      { name: "AR Paid Invoices", path: "/ar-ap-dash/paid" },
      { name: "AR MoM", path: "/ar-ap-dash/ar-mom" },
      { name: "AP Open Invoices", path: "/ar-ap-dash/ap-open" },
      { name: "AP Payments", path: "/ar-ap-dash/ap-payments" },
      { name: "AP MoM", path: "/ar-ap-dash/ap-mom" },
    ],
  },
  {
    id: "open-order-dash",
    name: "Open Order Dashboard",
    icon: "clipboard-list",
    href: "/open-order-dash/orders",
    pathPrefixes: ["/open-order-dash"],
    apiPrefixes: ["/api/open-orders", "/api/quotes"],
    subtabs: [
      { name: "Open Orders", path: "/open-order-dash/orders" },
      { name: "Backorder Report", path: "/open-order-dash/backorders" },
      { name: "Quotes", path: "/open-order-dash/quotes" },
      { name: "Customer Breakdown", path: "/open-order-dash/customer-breakdown" },
    ],
  },
  {
    id: "inventory-dash",
    name: "Inventory Dashboard",
    icon: "package",
    href: "/inventory-dash/overview",
    pathPrefixes: ["/inventory-dash"],
    apiPrefixes: ["/api/inventory"],
    subtabs: [
      { name: "Overview", path: "/inventory-dash/overview" },
      { name: "Value", path: "/inventory-dash/value" },
      { name: "GMROI / Turns", path: "/inventory-dash/gmroi" },
      { name: "Inventory Shorts", path: "/inventory-dash/shorts" },
      { name: "MoM", path: "/inventory-dash/mom" },
    ],
  },
  {
    id: "operations-dash",
    name: "Operations Dashboard",
    icon: "factory",
    href: "/operations-dash/overview",
    pathPrefixes: ["/operations-dash", "/warehouse-dash"],
    apiPrefixes: ["/api/ops"],
    subtabs: [
      { name: "Overview", path: "/operations-dash/overview" },
      { name: "Backorders", path: "/operations-dash/backorders" },
      { name: "Writers", path: "/operations-dash/writers" },
      { name: "Cycle Times", path: "/operations-dash/cycle-times" },
      { name: "Warehouse", path: "/operations-dash/warehouse" },
    ],
  },
  {
    id: "purchasing-dash",
    name: "Purchasing Dashboard",
    icon: "shopping-cart",
    href: "/purchasing-dash/overview",
    pathPrefixes: ["/purchasing-dash"],
    apiPrefixes: ["/api/purchasing"],
    subtabs: [
      { name: "Overview", path: "/purchasing-dash/overview" },
      { name: "Open POs", path: "/purchasing-dash/open-pos" },
      { name: "Receipts", path: "/purchasing-dash/receipts" },
      { name: "Vendors", path: "/purchasing-dash/vendors" },
      { name: "Late Inbound", path: "/purchasing-dash/late-inbound" },
    ],
  },
  {
    id: "executive-scorecards",
    name: "Executive Scorecard",
    icon: "trophy",
    href: "/executive-scorecards/customer",
    pathPrefixes: ["/executive-scorecards"],
    apiPrefixes: [
      "/api/customer-scorecard",
      "/api/vendor-scorecard",
      "/api/sales-scorecard",
      "/api/salesperson-scorecard",
    ],
    subtabs: [
      { name: "Customer Scorecard", path: "/executive-scorecards/customer" },
      { name: "Vendor Scorecard", path: "/executive-scorecards/vendor" },
      { name: "Sales Scorecard", path: "/executive-scorecards/sales" },
      { name: "Salesperson Scorecard", path: "/executive-scorecards/salesperson" },
    ],
  },
  {
    id: MIKES_360_TAB_ID,
    name: "Mike's 360",
    grantName: "Customer 360",
    icon: "compass",
    href: mikes360HomeHref(),
    pathPrefixes: ["/mikes-360"],
    apiPrefixes: ["/api/mikes-360"],
    subtabs: mikes360NavSubtabs(),
  },
  {
    id: MIKES_BUILDER_TAB_ID,
    name: "Mike's Builder",
    icon: "newspaper",
    href: MIKES_BUILDER_REPORT_SUBTAB.path,
    pathPrefixes: mikesBuilderPathPrefixes(),
    apiPrefixes: ["/api/reports", "/api/dashboards", "/api/builder", "/api/dashboard-builder"],
    subtabs: MIKES_BUILDER_SUBTABS,
  },
  {
    id: SETTINGS_TAB_ID,
    name: "Workspace",
    icon: "folders",
    href: "/settings/themes",
    tenantAlways: true,
    pathPrefixes: ["/settings"],
    apiPrefixes: ["/api/settings"],
    subtabs: [
      { name: "Themes", path: "/settings/themes" },
      { name: "Data Freshness", path: "/settings/freshness" },
      { name: "Audit Trail", path: "/settings/audit" },
      { name: "Help", path: "/settings/help" },
    ],
  },
  {
    id: "executive-scorecard-sliders",
    name: "Executive Scorecard Sliders",
    icon: "trending-up",
    href: "/executive-scorecard-sliders/customer",
    pathPrefixes: ["/executive-scorecard-sliders"],
    apiPrefixes: [
      "/api/customer-scorecard",
      "/api/vendor-scorecard",
      "/api/sales-scorecard",
      "/api/salesperson-scorecard",
    ],
    subtabs: [
      { name: "Customer Scorecard Slider", path: "/executive-scorecard-sliders/customer" },
      { name: "Vendor Scorecard Slider", path: "/executive-scorecard-sliders/vendor" },
      { name: "Sales Scorecard Slider", path: "/executive-scorecard-sliders/sales" },
      { name: "Salesperson Scorecard Slider", path: "/executive-scorecard-sliders/salesperson" },
    ],
  },
  {
    id: "briefing",
    name: "Briefing Settings",
    icon: "settings",
    path: "/briefing",
    href: "/briefing",
    pathPrefixes: ["/briefing"],
    apiPrefixes: ["/api/briefing"],
    subtabs: [],
  },
  {
    id: MASTER_SETTINGS_TAB_ID,
    name: "Master Settings",
    icon: "shield",
    href: "/master-settings/tenants",
    masterOnly: true,
    pathPrefixes: ["/master-settings", "/admin"],
    apiPrefixes: ["/api/master-settings", "/api/admin"],
    subtabs: [
      { name: "Tenants", path: "/master-settings/tenants" },
      { name: "User Master", path: "/admin/users" },
      { name: "CRM User Master", path: "/admin/crm-users" },
      { name: "CRM Salesman", path: "/master-settings/crm-salesman" },
      { name: "Audit Trail", path: "/master-settings/audit" },
      { name: "Ask Mike Admin", path: "/admin" },
    ],
  },
];

const GRANTABLE_NAV = NAV_SECTIONS.filter(function (section) {
  return !section.masterOnly && !section.tenantAlways && !section.grantOf;
});

export const GRANTABLE_TABS: GrantableTab[] = GRANTABLE_NAV.map(function (section) {
  return { id: section.id, name: section.grantName || section.name };
}).concat([ASK_MIKE_TAB]);

export const GRANTABLE_TAB_IDS: string[] = GRANTABLE_TABS.map(function (tab) {
  return tab.id;
});

const GRANTABLE_ID_SET: Record<string, boolean> = {};
for (let i = 0; i < GRANTABLE_TAB_IDS.length; i++) {
  GRANTABLE_ID_SET[GRANTABLE_TAB_IDS[i]] = true;
}

/** Drop a child that repeats the parent name. Same-path children with their own name stay. */
export function uniqueNavSubtabs(section: {
  name: string;
  href?: string;
  path?: string;
  subtabs: NavSubtab[];
}): NavSubtab[] {
  const out: NavSubtab[] = [];
  for (let i = 0; i < section.subtabs.length; i++) {
    const tab = section.subtabs[i];
    if (tab.name === section.name) continue;
    out.push(tab);
  }
  return out;
}

export function isGrantableTabId(value: string): boolean {
  return !!GRANTABLE_ID_SET[value];
}

/** User Master grant for a sidebar row. Category rows (What If Invoice) share the parent id. */
export function grantTabId(tabId: string): string {
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    if (NAV_SECTIONS[i].id === tabId) return NAV_SECTIONS[i].grantOf || tabId;
  }
  return tabId;
}

export function sanitizeGrantableTabIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < GRANTABLE_TAB_IDS.length; i++) {
    const id = GRANTABLE_TAB_IDS[i];
    for (let j = 0; j < value.length; j++) {
      const raw = String(value[j] == null ? "" : value[j]).trim();
      if (raw === id && !seen[id]) {
        seen[id] = true;
        out.push(id);
        break;
      }
    }
  }
  return out;
}

/** NULL in DB means all current grantable tabs. Explicit [] means none. */
export function parseStoredAllowedTabs(value: unknown): string[] | null {
  if (value == null || value === "") return null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text || text === "null") return null;
    try {
      return parseStoredAllowedTabs(JSON.parse(text));
    } catch {
      return null;
    }
  }
  if (!Array.isArray(value)) return null;
  return sanitizeGrantableTabIds(value);
}

export function storedTabsForSave(selected: string[]): string[] | null {
  const ids = sanitizeGrantableTabIds(selected);
  if (ids.length === GRANTABLE_TAB_IDS.length) return null;
  return ids;
}

export function displayAllowedTabs(stored: string[] | null): string[] {
  if (stored == null) return GRANTABLE_TAB_IDS.slice();
  return sanitizeGrantableTabIds(stored);
}

export function effectiveAllowedTabs(opts: { isMaster: boolean; stored: string[] | null }): string[] {
  if (opts.isMaster) {
    const ids: string[] = GRANTABLE_TAB_IDS.slice();
    ids.push(MASTER_SETTINGS_TAB_ID);
    return ids;
  }
  return displayAllowedTabs(opts.stored);
}

/** Union of per-membership tab grants. null stored = all grantable tabs. Order follows GRANTABLE_TAB_IDS. */
export function unionAllowedTabs(storedList: Array<string[] | null | undefined>): string[] {
  const lists: string[][] = [];
  for (let i = 0; i < storedList.length; i++) {
    const stored = storedList[i];
    if (stored == null) return GRANTABLE_TAB_IDS.slice();
    lists.push(displayAllowedTabs(stored));
  }
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let j = 0; j < GRANTABLE_TAB_IDS.length; j++) {
    const id = GRANTABLE_TAB_IDS[j];
    for (let k = 0; k < lists.length; k++) {
      const tabs = lists[k];
      for (let t = 0; t < tabs.length; t++) {
        if (tabs[t] === id && !seen[id]) {
          seen[id] = true;
          out.push(id);
        }
      }
    }
  }
  return out;
}

export type TabAccess = {
  isMaster: boolean;
  /** Missing/undefined (pre-deploy JWT) = all grantable tabs. */
  allowedTabs?: string[] | null;
  /**
   * Membership-wide GL lock. false = no unrestricted tenant (salesman-only).
   * Missing/undefined keeps GL visible (legacy JWT / Master / Demo / tenant_admin).
   */
  hasGlAccess?: boolean;
};

export function tabAccessFromUser(user: {
  isMaster?: boolean;
  allowedTabs?: string[] | null;
  hasGlAccess?: boolean | null;
} | null | undefined): TabAccess {
  return {
    isMaster: !!(user && user.isMaster),
    allowedTabs: user && Array.isArray(user.allowedTabs) ? user.allowedTabs : null,
    hasGlAccess: !user || user.hasGlAccess !== false,
  };
}

export function canAccessTab(opts: TabAccess, tabId: string): boolean {
  const grantId = grantTabId(tabId);
  if ((tabId === "gl-dash" || tabId === "what-if-gl") && opts.hasGlAccess === false) return false;
  if (opts.isMaster) return true;
  if (grantId === MASTER_SETTINGS_TAB_ID) return false;
  if (grantId === SETTINGS_TAB_ID) return true;
  if (!Array.isArray(opts.allowedTabs)) return isGrantableTabId(grantId);
  for (let i = 0; i < opts.allowedTabs.length; i++) {
    if (opts.allowedTabs[i] === grantId) return true;
  }
  return false;
}

export function canAccessAnyTab(opts: TabAccess, tabIds: string[]): boolean {
  for (let i = 0; i < tabIds.length; i++) {
    if (canAccessTab(opts, tabIds[i])) return true;
  }
  return false;
}

function pathMatchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + "/");
}

export function tabIdForPagePath(pathname: string): string | null {
  const path = pathname || "/";
  if (path === "/" || path === "/no-access" || path === "/forbidden") return null;
  if (
    path.startsWith("/login") ||
    path.startsWith("/crm") ||
    path.startsWith("/collections") ||
    path.startsWith("/cycle-count") ||
    path.startsWith("/truck-routing")
  ) {
    return null;
  }
  if (isPublicLegalPath(path)) return null;
  let bestId: string | null = null;
  let bestLen = -1;
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    const section = NAV_SECTIONS[i];
    for (let j = 0; j < section.pathPrefixes.length; j++) {
      const prefix = section.pathPrefixes[j];
      if (pathMatchesPrefix(path, prefix) && prefix.length > bestLen) {
        bestId = section.id;
        bestLen = prefix.length;
      }
    }
  }
  return bestId;
}

const OPEN_API_PREFIXES = ["/api/filters", "/api/version", "/api/auth", "/api/schema", "/api/freshness", "/api/table-views"];

function isOpenApiPath(path: string): boolean {
  for (let i = 0; i < OPEN_API_PREFIXES.length; i++) {
    if (pathMatchesPrefix(path, OPEN_API_PREFIXES[i])) return true;
  }
  return false;
}

function drilldownDashTabId(dash: string | null): string {
  const key = String(dash || "").trim();
  if (key === "orders" || key === "quotes") return "open-order-dash";
  if (key === "ar-open" || key === "ar-paid" || key === "ap-open" || key === "ap-paid") return "ar-ap-dash";
  if (key === "inventory") return "inventory-dash";
  if (key === "purchasing") return "purchasing-dash";
  if (key === "returns") return "returns-dash";
  return "invoice-dash";
}

export function tabIdsForApiPath(pathname: string, searchParams?: { get(name: string): string | null }): string[] | null {
  const path = pathname || "/";
  if (isOpenApiPath(path)) return null;
  if (pathMatchesPrefix(path, "/api/ask")) return [ASK_MIKE_TAB_ID];
  if (pathMatchesPrefix(path, "/api/predict")) return [ASK_MIKE_TAB_ID, "executive-overview"];
  if (pathMatchesPrefix(path, "/api/mom")) {
    const section = searchParams && searchParams.get ? String(searchParams.get("section") || "").trim() : "";
    if (section === "inventory") return ["inventory-dash"];
    if (section === "ar" || section === "ap") return ["ar-ap-dash"];
    return ["ar-ap-dash", "inventory-dash"];
  }
  if (pathMatchesPrefix(path, "/api/drilldown")) {
    const dash = searchParams && searchParams.get ? searchParams.get("dash") : null;
    const ids = [drilldownDashTabId(dash)];
    const whatIf = searchParams && searchParams.get ? searchParams.get("whatIf") : null;
    if (
      whatIf &&
      (ids.indexOf("invoice-dash") >= 0 ||
        ids.indexOf("open-order-dash") >= 0 ||
        ids.indexOf("returns-dash") >= 0 ||
        ids.indexOf("ar-ap-dash") >= 0 ||
        ids.indexOf("inventory-dash") >= 0) &&
      ids.indexOf("what-if") < 0
    ) {
      ids.push("what-if");
    }
    return ids;
  }
  const hits: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    const section = NAV_SECTIONS[i];
    for (let j = 0; j < section.apiPrefixes.length; j++) {
      if (pathMatchesPrefix(path, section.apiPrefixes[j])) {
        if (!seen[section.id]) {
          seen[section.id] = true;
          hits.push(section.id);
        }
        break;
      }
    }
  }
  return hits.length ? hits : null;
}

export function hrefForTab(tabId: string): string {
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    if (NAV_SECTIONS[i].id === tabId) return NAV_SECTIONS[i].href;
  }
  return "/no-access";
}

export function firstAllowedHref(opts: TabAccess): string {
  if (canAccessTab(opts, "invoice-dash")) return hrefForTab("invoice-dash");
  for (let i = 0; i < GRANTABLE_NAV.length; i++) {
    if (canAccessTab(opts, GRANTABLE_NAV[i].id)) return GRANTABLE_NAV[i].href;
  }
  if (canAccessTab(opts, SETTINGS_TAB_ID)) return hrefForTab(SETTINGS_TAB_ID);
  return "/no-access";
}

export function expandedSectionName(pathname: string): string {
  const path = pathname || "/";
  if (path === "/" || path === "/no-access" || path === "/forbidden") return "";
  const id = tabIdForPagePath(pathname);
  if (!id) return "";
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    if (NAV_SECTIONS[i].id === id) return NAV_SECTIONS[i].name;
  }
  return "";
}
