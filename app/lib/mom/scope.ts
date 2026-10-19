/**
 * Single-tenant MoM GET scoping. Frozen company snapshots have no salesman
 * dimension — restricted reps must never receive those totals or names.
 *
 * AR can be recomputed from the live AR Open / Paid salesman lock.
 * AP and Inventory have no customer/salesman dimension → lock the tiles.
 * Restricted reps cannot capture: GET canBackfill is false and POST is 403.
 * Unrestricted / admin POST stays company-level as on main.
 */

import type { SessionTenant } from "../auth/sessionTenant";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { tenantUiLabel } from "../auth/tenantFilter";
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
};

export function salesmanScopeIsForced(scope: SalesmanScope | null | undefined): boolean {
  return !!(scope && scope.mode === "forced");
}

/** AR open/paid rows carry salesman + customer. AP / inventory snapshots do not. */
export function momSectionCanRepScope(section: MomSection): boolean {
  return section === "ar";
}

export async function salesmanScopeForMomRead(tenant: SessionTenant): Promise<SalesmanScope> {
  const { querySalesmanScope, resolveTenantScope } = await import("../tenant-scope");
  const tenantScope = await resolveTenantScope(tenant, tenant.tenantId);
  return querySalesmanScope(tenantScope);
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
  return {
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
  };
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

  return {
    section: payload.section,
    currentMonthKey: payload.currentMonthKey,
    selectedMonth: payload.selectedMonth,
    months: payload.months,
    selected: scopeSnap(payload.selected),
    prior: payload.prior ? lockMomSnapshot(payload.prior) : null,
    trend: trend,
    canBackfill: false,
    access: "rep_scoped",
  };
}

export async function applyMomReadScope(opts: {
  request: Request;
  tenant: SessionTenant;
  section: MomSection;
  payload: MomDashboardPayload;
}): Promise<MomDashboardPayload> {
  const salesmanScope = await salesmanScopeForMomRead(opts.tenant);
  if (!salesmanScopeIsForced(salesmanScope)) return opts.payload;
  if (!momSectionCanRepScope(opts.section)) {
    return applyLockedMomDashboard(opts.payload);
  }
  try {
    const { loadSectionKpis } = await import("./capture");
    const liveKpis = await loadSectionKpis({
      request: opts.request,
      companyTag: opts.tenant.tenantCompanyTag,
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
  tenant: SessionTenant;
  section: MomSection;
  monthKey: string;
  tenantName?: string;
}): Promise<{ kind: "svg"; svg: string } | { kind: "locked" } | { kind: "pass" }> {
  const salesmanScope = await salesmanScopeForMomRead(opts.tenant);
  if (!salesmanScopeIsForced(salesmanScope)) return { kind: "pass" };
  if (!momSectionCanRepScope(opts.section) || opts.monthKey !== currentMonthKey()) {
    return { kind: "locked" };
  }
  try {
    const { loadSectionKpis } = await import("./capture");
    const liveKpis = await loadSectionKpis({
      request: opts.request,
      companyTag: opts.tenant.tenantCompanyTag,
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
          tenantCompanyTag: opts.tenant.tenantCompanyTag,
        }),
        kpis: liveKpis,
        captureKind: "auto",
      }),
    };
  } catch {
    return { kind: "locked" };
  }
}
