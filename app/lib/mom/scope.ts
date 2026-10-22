/**
 * MoM GET scoping. Frozen company snapshots have no salesman dimension —
 * restricted reps must never receive those totals or names.
 *
 * The lock is for the tenant actually being read (not the JWT active tenant).
 * Combined / multi-tenant: if any tenant in the scope is salesman-restricted,
 * lock the merged dashboard so company totals cannot leak through the sum.
 *
 * AR can be recomputed from the live AR Open / Paid salesman lock.
 * AP and Inventory have no customer/salesman dimension → lock the tiles.
 * Restricted reps cannot capture: GET canBackfill is false and POST is 403.
 * Unrestricted / admin POST stays company-level as on main.
 */

import type { SessionTenant } from "../auth/sessionTenant";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { tenantUiLabel } from "../auth/tenantFilter";
import type { TenantScope } from "../tenant-scope";
import { currentMonthKey } from "./clock";
import { dashboardPayload } from "./payload";
import { buildMomPreviewSvg } from "./preview";
import type {
  MomFrozenKpis,
  MomKpiCard,
  MomSection,
  MomSnapshotRow,
  MomTrendSeries,
} from "./types";

export const MOM_LOCKED_REASON = "Not available for your access level";
export const MOM_CAPTURE_FORBIDDEN = "Snapshot capture isn't available for your access level";

export type MomDashboardPayload = ReturnType<typeof dashboardPayload> & {
  access?: "rep_scoped" | "locked";
  lockReason?: string;
  combined?: boolean;
  missingSnapshotTenants?: string[];
};

export function salesmanScopeIsForced(scope: SalesmanScope | null | undefined): boolean {
  return !!(scope && scope.mode === "forced");
}

/** AR open/paid rows carry salesman + customer. AP / inventory snapshots do not. */
export function momSectionCanRepScope(section: MomSection): boolean {
  return section === "ar";
}

export function momScopeTenantIsForced(scope: TenantScope | null | undefined, tag: string): boolean {
  if (!scope || !tag || !Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tag)) return false;
  return scope.salesmanByTenant[tag] != null;
}

export function momScopeIsSalesmanRestricted(scope: TenantScope | null | undefined): boolean {
  if (!scope) return false;
  const tags = scope.tenantTags || [];
  for (let i = 0; i < tags.length; i++) {
    if (momScopeTenantIsForced(scope, tags[i])) return true;
  }
  return false;
}

/** Resolve the lock for the tenant being read, never the JWT active tenant alone. */
export async function salesmanScopeForMomRead(
  tenant: SessionTenant,
  readTenantId?: string | null
): Promise<SalesmanScope> {
  const { querySalesmanScope, resolveTenantScope } = await import("../tenant-scope");
  const tenantScope = await resolveTenantScope(tenant, readTenantId || tenant.tenantId);
  return querySalesmanScope(tenantScope);
}

function withDashboardExtras(payload: MomDashboardPayload, next: MomDashboardPayload): MomDashboardPayload {
  if (payload.combined) next.combined = true;
  if (payload.missingSnapshotTenants) next.missingSnapshotTenants = payload.missingSnapshotTenants;
  return next;
}

function lockCard(card: MomKpiCard): MomKpiCard {
  return {
    key: card.key,
    label: card.label,
    value: null,
    format: card.format,
    group: card.group,
    locked: true,
    lockReason: MOM_LOCKED_REASON,
  };
}

export function lockMomKpis(kpis: MomFrozenKpis): MomFrozenKpis {
  const cards = kpis && Array.isArray(kpis.cards) ? kpis.cards : [];
  return {
    version: 1,
    asOf: null,
    cards: cards.map(lockCard),
    highlights: [],
  };
}

export function lockMomSnapshot(snap: MomSnapshotRow): MomSnapshotRow {
  return {
    id: snap.id,
    tenantId: snap.tenantId,
    section: snap.section,
    monthKey: snap.monthKey,
    capturedAt: snap.capturedAt,
    captureKind: snap.captureKind,
    asOf: null,
    kpis: lockMomKpis(snap.kpis),
    hasPreview: false,
  };
}

function lockTrend(trend: MomTrendSeries[]): MomTrendSeries[] {
  return (trend || []).map(function (series) {
    return {
      key: series.key,
      label: series.label,
      format: series.format,
      points: (series.points || []).map(function (pt) {
        return {
          monthKey: pt.monthKey,
          label: pt.label,
          value: null,
          locked: true,
          lockReason: MOM_LOCKED_REASON,
        };
      }),
    };
  });
}

export function applyLockedMomDashboard(payload: MomDashboardPayload): MomDashboardPayload {
  return withDashboardExtras(payload, {
    section: payload.section,
    currentMonthKey: payload.currentMonthKey,
    selectedMonth: payload.selectedMonth,
    months: payload.months,
    selected: payload.selected ? lockMomSnapshot(payload.selected) : null,
    prior: payload.prior ? lockMomSnapshot(payload.prior) : null,
    trend: lockTrend(payload.trend),
    canBackfill: false,
    access: "locked",
    lockReason: MOM_LOCKED_REASON,
  });
}

function cardValue(kpis: MomFrozenKpis, key: string): number | null {
  const cards = kpis && Array.isArray(kpis.cards) ? kpis.cards : [];
  for (let i = 0; i < cards.length; i++) {
    if (cards[i].key === key) return cards[i].value;
  }
  return null;
}

export function applyRepScopedArDashboard(opts: {
  payload: MomDashboardPayload;
  liveKpis: MomFrozenKpis;
}): MomDashboardPayload {
  const payload = opts.payload;
  const live = opts.liveKpis;
  const current = payload.currentMonthKey;

  function scopeSnap(snap: MomSnapshotRow | null): MomSnapshotRow | null {
    if (!snap) return null;
    if (snap.monthKey === current) {
      return {
        id: snap.id,
        tenantId: snap.tenantId,
        section: snap.section,
        monthKey: snap.monthKey,
        capturedAt: snap.capturedAt,
        captureKind: snap.captureKind,
        asOf: live.asOf,
        kpis: live,
        hasPreview: true,
      };
    }
    return lockMomSnapshot(snap);
  }

  const trend = (payload.trend || []).map(function (series) {
    const liveValue = cardValue(live, series.key);
    return {
      key: series.key,
      label: series.label,
      format: series.format,
      points: (series.points || []).map(function (pt) {
        if (pt.monthKey === current) {
          return { monthKey: pt.monthKey, label: pt.label, value: liveValue };
        }
        return {
          monthKey: pt.monthKey,
          label: pt.label,
          value: null,
          locked: true,
          lockReason: MOM_LOCKED_REASON,
        };
      }),
    };
  });

  return withDashboardExtras(payload, {
    section: payload.section,
    currentMonthKey: payload.currentMonthKey,
    selectedMonth: payload.selectedMonth,
    months: payload.months,
    selected: scopeSnap(payload.selected),
    prior: payload.prior ? lockMomSnapshot(payload.prior) : null,
    trend: trend,
    canBackfill: false,
    access: "rep_scoped",
  });
}

export async function applyMomReadScope(opts: {
  request: Request;
  tenant: SessionTenant | null;
  section: MomSection;
  payload: MomDashboardPayload;
  readTenantId?: string | null;
  readCompanyTag?: string | null;
  tenantScope?: TenantScope | null;
}): Promise<MomDashboardPayload> {
  if (opts.tenantScope && opts.tenantScope.mode === "combined" && opts.tenantScope.tenants.length > 1) {
    if (momScopeIsSalesmanRestricted(opts.tenantScope)) {
      return applyLockedMomDashboard(opts.payload);
    }
    return opts.payload;
  }
  if (!opts.tenant) {
    if (opts.tenantScope && momScopeIsSalesmanRestricted(opts.tenantScope)) {
      return applyLockedMomDashboard(opts.payload);
    }
    return opts.payload;
  }
  const salesmanScope = await salesmanScopeForMomRead(opts.tenant, opts.readTenantId);
  if (!salesmanScopeIsForced(salesmanScope)) return opts.payload;
  if (!momSectionCanRepScope(opts.section)) {
    return applyLockedMomDashboard(opts.payload);
  }
  try {
    const { loadSectionKpis } = await import("./capture");
    const liveKpis = await loadSectionKpis({
      request: opts.request,
      companyTag: opts.readCompanyTag || opts.tenant.tenantCompanyTag,
      section: "ar",
      mode: "session",
    });
    return applyRepScopedArDashboard({ payload: opts.payload, liveKpis: liveKpis });
  } catch {
    return applyLockedMomDashboard(opts.payload);
  }
}

export async function momPreviewForRestrictedRead(opts: {
  request: Request;
  tenant: SessionTenant | null;
  section: MomSection;
  monthKey: string;
  tenantName?: string;
  readTenantId?: string | null;
  readCompanyTag?: string | null;
  tenantScope?: TenantScope | null;
}): Promise<{ kind: "svg"; svg: string } | { kind: "locked" } | { kind: "pass" }> {
  if (opts.tenantScope && opts.tenantScope.mode === "combined" && opts.tenantScope.tenants.length > 1) {
    return momScopeIsSalesmanRestricted(opts.tenantScope) ? { kind: "locked" } : { kind: "pass" };
  }
  if (!opts.tenant) {
    return opts.tenantScope && momScopeIsSalesmanRestricted(opts.tenantScope)
      ? { kind: "locked" }
      : { kind: "pass" };
  }
  const salesmanScope = await salesmanScopeForMomRead(opts.tenant, opts.readTenantId);
  if (!salesmanScopeIsForced(salesmanScope)) return { kind: "pass" };
  if (!momSectionCanRepScope(opts.section) || opts.monthKey !== currentMonthKey()) {
    return { kind: "locked" };
  }
  const companyTag = opts.readCompanyTag || opts.tenant.tenantCompanyTag;
  try {
    const { loadSectionKpis } = await import("./capture");
    const liveKpis = await loadSectionKpis({
      request: opts.request,
      companyTag: companyTag,
      section: "ar",
      mode: "session",
    });
    return {
      kind: "svg",
      svg: buildMomPreviewSvg({
        section: "ar",
        monthKey: opts.monthKey,
        tenantName: tenantUiLabel({
          tenantName: opts.tenantName,
          tenantCompanyTag: companyTag,
        }),
        kpis: liveKpis,
        captureKind: "auto",
      }),
    };
  } catch {
    return { kind: "locked" };
  }
}
