/**
 * Master-only usage-by-tenant reports. Pure aggregation — no DB, no NTE_*.
 * Live reads: app/lib/admin/usage/load.ts (audit_events, crm_*, collection_*).
 *
 * Shell: Coder 1 /admin + AskMikeAdminChrome. Import the report, not chrome:
 *   import UsageByTenantReport from "../components/admin/UsageByTenantReport";
 */

import { COLLECTIONS_PRODUCT_NAME, CRM_PRODUCT_NAME, PRODUCT_NAME } from "../../brand";
import { tenantUiLabel } from "../../auth/tenantFilter";
import { askMikeAdminApiHref, askMikeAdminHref } from "../../auth/askMikeAdmin";

export const USAGE_PRODUCT_IDS = ["bi", "crm", "collections"] as const;
export type UsageProductId = (typeof USAGE_PRODUCT_IDS)[number];

export const USAGE_DAYS_OPTIONS = [7, 30, 90] as const;
export type UsageDays = (typeof USAGE_DAYS_OPTIONS)[number];

export const USAGE_REPORT_HREF = askMikeAdminHref("usage");
export const USAGE_REPORT_API = askMikeAdminApiHref("usage");

export const USAGE_PRODUCT_LABELS: Record<UsageProductId, string> = {
  bi: PRODUCT_NAME,
  crm: CRM_PRODUCT_NAME,
  collections: COLLECTIONS_PRODUCT_NAME,
};

export type UsageSourceStatus = {
  id: string;
  label: string;
  available: boolean;
  error?: string;
};

export type UsageEvent = {
  tenantKey: string;
  actorKey?: string | null;
  at: string;
  category: string;
  label?: string;
  /** Defaults to 1. Used when SQL already grouped rows. */
  weight?: number;
};

export type UsageTenantInput = {
  id: string;
  name: string;
  companyTag: string;
  productEnabled: boolean;
};

export type UsageTenantRow = {
  tenantId: string;
  tenantName: string;
  companyTag: string;
  displayLabel: string;
  productEnabled: boolean;
  lastActivityAt: string | null;
  events: number;
  uniqueActors: number;
  metrics: Record<string, number>;
};

export type UsageDayPoint = { date: string; events: number };
export type UsageBreakdownRow = { key: string; label: string; count: number };

export type UsageReport = {
  product: UsageProductId;
  productLabel: string;
  days: UsageDays;
  from: string;
  to: string;
  sources: UsageSourceStatus[];
  summary: {
    tenantsWithUsage: number;
    totalEvents: number;
    uniqueActors: number;
    lastActivityAt: string | null;
  };
  tenants: UsageTenantRow[];
  series: UsageDayPoint[];
  breakdown: UsageBreakdownRow[];
  empty: boolean;
  insufficient: boolean;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUsageProductId(value: unknown): value is UsageProductId {
  const id = String(value == null ? "" : value).trim();
  for (let i = 0; i < USAGE_PRODUCT_IDS.length; i++) {
    if (USAGE_PRODUCT_IDS[i] === id) return true;
  }
  return false;
}

export function parseUsageProduct(value: unknown): UsageProductId {
  const id = String(value == null ? "" : value).trim();
  if (isUsageProductId(id)) return id;
  return "bi";
}

export function clampUsageDays(value: unknown): UsageDays {
  const n = Number(value);
  if (n === 7) return 7;
  if (n === 90) return 90;
  return 30;
}

export function usageRange(days: UsageDays, now: Date = new Date()): { from: string; to: string; fromDate: Date } {
  const end = new Date(now.getTime());
  const to = utcDateKey(end);
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { from: utcDateKey(start), to: to, fromDate: start };
}

export function utcDateKey(value: Date | string): string {
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const d = new Date(value);
    if (isNaN(d.getTime())) return "";
    return utcDateKey(d);
  }
  const y = value.getUTCFullYear();
  const m = String(value.getUTCMonth() + 1).padStart(2, "0");
  const d = String(value.getUTCDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
}

export function productForAuditAction(action: string): UsageProductId {
  const a = String(action || "").trim();
  if (a.indexOf("collections.") === 0) return "collections";
  if (a.indexOf("crm.") === 0) return "crm";
  return "bi";
}

export function biUsageCategory(action: string): string {
  const a = String(action || "").trim();
  if (a.indexOf("export.") === 0 || a.indexOf(".export") >= 0) return "exports";
  if (a.indexOf("report.") === 0) return "reports";
  if (a.indexOf("ask.") === 0) return "ask";
  if (a.indexOf("dashboard.") === 0) return "dashboards";
  if (a.indexOf("gl.") === 0 || a.indexOf("mom.") === 0) return "financial";
  if (a.indexOf("briefing.") === 0) return "briefing";
  if (
    a.indexOf("user.") === 0 ||
    a.indexOf("tenant.") === 0 ||
    a.indexOf("tab.") === 0 ||
    a.indexOf("workspace.") === 0
  ) {
    return "settings";
  }
  return "other";
}

export function collectionsUsageCategory(action: string): string {
  const a = String(action || "").trim();
  if (a.indexOf("letter") >= 0) return "letters";
  if (a.indexOf("promise") >= 0) return "promises";
  if (a.indexOf("note") >= 0) return "notes";
  if (a.indexOf("task") >= 0) return "tasks";
  if (a.indexOf("chase") >= 0) return "chase";
  if (a.indexOf("logo") >= 0 || a.indexOf("letterhead") >= 0) return "branding";
  return "other";
}

export function crmUsageCategory(eventType: string): string {
  const a = String(eventType || "").trim();
  if (a.indexOf("opportunity") >= 0) return "opportunities";
  if (a.indexOf("quote") >= 0) return "quotes";
  if (a.indexOf("prospect") >= 0) return "prospects";
  if (a.indexOf("contact") >= 0) return "contacts";
  if (a.indexOf("activity") >= 0) return "activities";
  return "other";
}

export function usageCategoryForProduct(product: UsageProductId, action: string): string {
  if (product === "crm") return crmUsageCategory(action);
  if (product === "collections") return collectionsUsageCategory(action);
  return biUsageCategory(action);
}

export const USAGE_METRIC_COLUMNS: Record<UsageProductId, { key: string; label: string }[]> = {
  bi: [
    { key: "exports", label: "Exports" },
    { key: "reports", label: "Reports" },
    { key: "ask", label: "Ask Mike" },
    { key: "dashboards", label: "Dashboards" },
    { key: "financial", label: "GL / MoM" },
    { key: "briefing", label: "Briefing" },
  ],
  crm: [
    { key: "activities", label: "Activities" },
    { key: "opportunities", label: "Opportunities" },
    { key: "quotes", label: "Quotes" },
    { key: "prospects", label: "Prospects" },
    { key: "contacts", label: "Contacts" },
  ],
  collections: [
    { key: "letters", label: "Letters" },
    { key: "promises", label: "Promises" },
    { key: "notes", label: "Notes / calls" },
    { key: "tasks", label: "Tasks" },
    { key: "chase", label: "Chase" },
  ],
};

export function resolveUsageTenantId(
  tenantKey: string,
  tenants: UsageTenantInput[]
): string | null {
  const raw = String(tenantKey || "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  for (let i = 0; i < tenants.length; i++) {
    if (tenants[i].id === raw) return tenants[i].id;
  }
  for (let i = 0; i < tenants.length; i++) {
    if (String(tenants[i].companyTag || "").trim().toLowerCase() === lower) {
      return tenants[i].id;
    }
  }
  if (UUID_RE.test(raw)) return raw;
  return null;
}

function bump(map: Record<string, number>, key: string, n = 1) {
  map[key] = (map[key] || 0) + n;
}

export function fillUsageSeries(from: string, to: string, counts: Record<string, number>): UsageDayPoint[] {
  const out: UsageDayPoint[] = [];
  const start = new Date(from + "T00:00:00.000Z");
  const end = new Date(to + "T00:00:00.000Z");
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return out;
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime()) {
    const key = utcDateKey(cursor);
    out.push({ date: key, events: counts[key] || 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

export function productEnabledFor(
  product: UsageProductId,
  flags: { bi?: boolean; crm?: boolean; collections?: boolean } | null | undefined
): boolean {
  if (!flags) return product === "bi";
  if (product === "crm") return !!flags.crm;
  if (product === "collections") return !!flags.collections;
  return flags.bi !== false;
}

export function buildUsageReport(input: {
  product: UsageProductId;
  days: UsageDays;
  now?: Date;
  tenants: UsageTenantInput[];
  events: UsageEvent[];
  sources: UsageSourceStatus[];
}): UsageReport {
  const days = clampUsageDays(input.days);
  const range = usageRange(days, input.now || new Date());
  const tenantById: Record<string, UsageTenantInput> = {};
  for (let i = 0; i < input.tenants.length; i++) {
    tenantById[input.tenants[i].id] = input.tenants[i];
  }

  type Acc = {
    tenant: UsageTenantInput | { id: string; name: string; companyTag: string; productEnabled: boolean };
    events: number;
    actors: Record<string, boolean>;
    lastActivityAt: string | null;
    metrics: Record<string, number>;
  };
  const byTenant: Record<string, Acc> = {};
  const dayCounts: Record<string, number> = {};
  const breakdownCounts: Record<string, { label: string; count: number }> = {};
  const globalActors: Record<string, boolean> = {};
  let lastActivityAt: string | null = null;
  let totalEvents = 0;

  for (let i = 0; i < input.events.length; i++) {
    const ev = input.events[i];
    const at = utcDateKey(ev.at);
    if (at && (at < range.from || at > range.to)) continue;
    const tenantId = resolveUsageTenantId(ev.tenantKey, input.tenants);
    const known = tenantId && tenantById[tenantId] ? tenantById[tenantId] : null;
    const id = tenantId || String(ev.tenantKey || "").trim() || "unknown";
    if (!byTenant[id]) {
      byTenant[id] = {
        tenant: known || {
          id: id,
          name: id === "unknown" ? "Unscoped / unknown tenant" : id,
          companyTag: "",
          productEnabled: false,
        },
        events: 0,
        actors: {},
        lastActivityAt: null,
        metrics: {},
      };
    }
    const acc = byTenant[id];
    const weight = Number(ev.weight);
    const n = Number.isFinite(weight) && weight > 0 ? Math.floor(weight) : 1;
    acc.events += n;
    totalEvents += n;
    const category = ev.category || "other";
    bump(acc.metrics, category, n);
    const actor = String(ev.actorKey || "").trim();
    if (actor) {
      acc.actors[actor] = true;
      globalActors[actor] = true;
    }
    if (ev.at && (!acc.lastActivityAt || ev.at > acc.lastActivityAt)) acc.lastActivityAt = ev.at;
    if (ev.at && (!lastActivityAt || ev.at > lastActivityAt)) lastActivityAt = ev.at;
    if (at) dayCounts[at] = (dayCounts[at] || 0) + n;
    const breakKey = category;
    if (!breakdownCounts[breakKey]) {
      breakdownCounts[breakKey] = {
        label: ev.label || titleCase(breakKey),
        count: 0,
      };
    }
    breakdownCounts[breakKey].count += n;
  }

  const tenants: UsageTenantRow[] = [];
  const seen: Record<string, boolean> = {};
  for (const id in byTenant) {
    if (!Object.prototype.hasOwnProperty.call(byTenant, id)) continue;
    const acc = byTenant[id];
    seen[id] = true;
    tenants.push(toTenantRow(acc));
  }
  for (let i = 0; i < input.tenants.length; i++) {
    const t = input.tenants[i];
    if (seen[t.id]) continue;
    if (!t.productEnabled) continue;
    tenants.push({
      tenantId: t.id,
      tenantName: t.name,
      companyTag: t.companyTag,
      displayLabel: tenantUiLabel(t),
      productEnabled: true,
      lastActivityAt: null,
      events: 0,
      uniqueActors: 0,
      metrics: {},
    });
  }
  tenants.sort(function (a, b) {
    if (b.events !== a.events) return b.events - a.events;
    return a.displayLabel.localeCompare(b.displayLabel);
  });

  const breakdown: UsageBreakdownRow[] = [];
  for (const key in breakdownCounts) {
    if (!Object.prototype.hasOwnProperty.call(breakdownCounts, key)) continue;
    breakdown.push({ key: key, label: breakdownCounts[key].label, count: breakdownCounts[key].count });
  }
  breakdown.sort(function (a, b) {
    return b.count - a.count;
  });

  let uniqueActors = 0;
  for (const k in globalActors) {
    if (Object.prototype.hasOwnProperty.call(globalActors, k)) uniqueActors += 1;
  }
  let tenantsWithUsage = 0;
  for (let i = 0; i < tenants.length; i++) {
    if (tenants[i].events > 0) tenantsWithUsage += 1;
  }

  let insufficient = false;
  for (let i = 0; i < input.sources.length; i++) {
    if (!input.sources[i].available) {
      insufficient = true;
      break;
    }
  }

  return {
    product: input.product,
    productLabel: USAGE_PRODUCT_LABELS[input.product],
    days: days,
    from: range.from,
    to: range.to,
    sources: input.sources.slice(),
    summary: {
      tenantsWithUsage: tenantsWithUsage,
      totalEvents: totalEvents,
      uniqueActors: uniqueActors,
      lastActivityAt: lastActivityAt,
    },
    tenants: tenants,
    series: fillUsageSeries(range.from, range.to, dayCounts),
    breakdown: breakdown,
    empty: totalEvents === 0,
    insufficient: insufficient,
  };
}

function toTenantRow(acc: {
  tenant: { id: string; name: string; companyTag: string; productEnabled: boolean };
  events: number;
  actors: Record<string, boolean>;
  lastActivityAt: string | null;
  metrics: Record<string, number>;
}): UsageTenantRow {
  let uniqueActors = 0;
  for (const k in acc.actors) {
    if (Object.prototype.hasOwnProperty.call(acc.actors, k)) uniqueActors += 1;
  }
  return {
    tenantId: acc.tenant.id,
    tenantName: acc.tenant.name,
    companyTag: acc.tenant.companyTag,
    displayLabel: tenantUiLabel(acc.tenant),
    productEnabled: acc.tenant.productEnabled,
    lastActivityAt: acc.lastActivityAt,
    events: acc.events,
    uniqueActors: uniqueActors,
    metrics: acc.metrics,
  };
}

function titleCase(value: string) {
  const s = String(value || "").replace(/[_-]+/g, " ").trim();
  if (!s) return "Other";
  return s.charAt(0).toUpperCase() + s.slice(1);
}
