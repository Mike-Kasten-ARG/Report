/**
 * Combined AR/AP (and inventory) MoM snapshots (B12).
 *
 * Per-tenant fan-out + TypeScript merge, same shape as #400
 * (`mergeArPaidSlices` / `presentArPaid`).
 *
 * Pitfall N1: sum signed card values first. Recompute ratios (overduePct,
 * onTimePct, DPO/DSO) from the summed numerators/denominators. Take abs only
 * after the merge (highlight rank).
 */

import { ALL_TENANTS_LABEL } from "./tenantScopeConstants";
import { dashboardPayload } from "./mom/payload";
import type {
  MomFrozenKpis,
  MomHighlight,
  MomKpiCard,
  MomSection,
  MomSnapshotRow,
} from "./mom/types";

export type MomDashboardSlice = {
  tag: string;
  tenantId: string;
  snapshots: MomSnapshotRow[];
};

function cardValue(kpis: MomFrozenKpis | null | undefined, key: string): number | null {
  const cards = kpis && kpis.cards ? kpis.cards : [];
  for (let i = 0; i < cards.length; i++) {
    if (cards[i].key === key) {
      const value = cards[i].value;
      return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
    }
  }
  return null;
}

function sumKey(parts: { kpis: MomFrozenKpis }[], key: string): number {
  let sum = 0;
  for (let i = 0; i < parts.length; i++) {
    const value = cardValue(parts[i].kpis, key);
    if (value != null) sum += value;
  }
  return sum;
}

function weightedRatio(
  parts: { kpis: MomFrozenKpis }[],
  valueKey: string,
  weightKey: string
): number | null {
  let weighted = 0;
  let weight = 0;
  for (let i = 0; i < parts.length; i++) {
    const value = cardValue(parts[i].kpis, valueKey);
    const w = cardValue(parts[i].kpis, weightKey);
    if (value == null || w == null || !w) continue;
    weighted += value * w;
    weight += w;
  }
  if (!weight) return null;
  return weighted / weight;
}

function recomputePct(
  parts: { kpis: MomFrozenKpis }[],
  key: string
): number | null {
  if (key === "overduePct") {
    const overdue = sumKey(parts, "overdueAmt");
    const balance = sumKey(parts, "openBalance");
    if (!balance) return null;
    return (overdue / balance) * 100;
  }
  if (key === "onTimePct") {
    let onTime = 0;
    let invoices = 0;
    for (let i = 0; i < parts.length; i++) {
      const paid = cardValue(parts[i].kpis, "paidInvoices");
      const pct = cardValue(parts[i].kpis, "onTimePct");
      if (paid == null || pct == null) continue;
      onTime += paid * (pct / 100);
      invoices += paid;
    }
    if (!invoices) return null;
    return (onTime / invoices) * 100;
  }
  return null;
}

export function mergeFrozenKpis(parts: { tag: string; kpis: MomFrozenKpis }[]): MomFrozenKpis {
  let template: MomKpiCard[] = [];
  let asOf: string | null = null;
  for (let i = 0; i < parts.length; i++) {
    const cards = parts[i].kpis && parts[i].kpis.cards ? parts[i].kpis.cards : [];
    if (cards.length && !template.length) template = cards;
    const nextAsOf = parts[i].kpis && parts[i].kpis.asOf ? String(parts[i].kpis.asOf) : "";
    if (nextAsOf && (!asOf || nextAsOf < asOf)) asOf = nextAsOf;
  }
  const cards: MomKpiCard[] = template.map(function (card) {
    let value: number | null = null;
    if (card.format === "pct") {
      value = recomputePct(parts, card.key);
    } else if (card.key === "dpo") {
      value = weightedRatio(parts, "dpo", "paidInvoices");
    } else if (card.key === "dso") {
      value = weightedRatio(parts, "dso", "payments");
      if (value == null) value = weightedRatio(parts, "dso", "paidAmt");
    } else if (card.format === "weeks") {
      value = weightedRatio(parts, card.key, "atRiskSkus");
      if (value == null) value = weightedRatio(parts, card.key, "totalOnHand");
    } else {
      let sum = 0;
      let n = 0;
      for (let i = 0; i < parts.length; i++) {
        const next = cardValue(parts[i].kpis, card.key);
        if (next == null) continue;
        sum += next;
        n += 1;
      }
      value = n ? sum : null;
    }
    return {
      key: card.key,
      label: card.label,
      value: value,
      format: card.format,
      group: card.group,
    };
  });

  const highlights: MomHighlight[] = [];
  for (let i = 0; i < parts.length; i++) {
    const rows = parts[i].kpis && parts[i].kpis.highlights ? parts[i].kpis.highlights : [];
    for (let h = 0; h < rows.length; h++) {
      highlights.push(Object.assign({}, rows[h], { tenant: parts[i].tag }));
    }
  }
  highlights.sort(function (a, b) {
    return Math.abs(b.value) - Math.abs(a.value);
  });
  return {
    version: 1,
    asOf: asOf,
    cards: cards,
    highlights: highlights.slice(0, 8),
  };
}

export function mergeMomSnapshotsForDashboard(
  slices: MomDashboardSlice[],
  section: MomSection
): { snapshots: MomSnapshotRow[]; missingByMonth: Record<string, string[]> } {
  const byMonth: Record<string, { tag: string; tenantId: string; row: MomSnapshotRow }[]> = {};
  const tags: string[] = [];
  for (let i = 0; i < slices.length; i++) {
    const tag = String(slices[i].tag || "").trim();
    if (tag) tags.push(tag);
    const rows = slices[i].snapshots || [];
    for (let r = 0; r < rows.length; r++) {
      const monthKey = rows[r].monthKey;
      if (!byMonth[monthKey]) byMonth[monthKey] = [];
      byMonth[monthKey].push({ tag: tag, tenantId: slices[i].tenantId, row: rows[r] });
    }
  }
  const months = Object.keys(byMonth).sort(function (a, b) {
    return a < b ? 1 : a > b ? -1 : 0;
  });
  const snapshots: MomSnapshotRow[] = [];
  const missingByMonth: Record<string, string[]> = {};
  for (let m = 0; m < months.length; m++) {
    const monthKey = months[m];
    const parts = byMonth[monthKey];
    const have: Record<string, boolean> = {};
    for (let i = 0; i < parts.length; i++) have[String(parts[i].tag || "").toLowerCase()] = true;
    const missing: string[] = [];
    for (let i = 0; i < tags.length; i++) {
      if (!have[tags[i].toLowerCase()]) missing.push(tags[i]);
    }
    missingByMonth[monthKey] = missing;
    const kpis = mergeFrozenKpis(
      parts.map(function (part) {
        return { tag: part.tag, kpis: part.row.kpis };
      })
    );
    let capturedAt = parts[0].row.capturedAt;
    let captureKind = parts[0].row.captureKind;
    let asOf = kpis.asOf;
    let hasPreview = false;
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].row.capturedAt > capturedAt) capturedAt = parts[i].row.capturedAt;
      if (parts[i].row.captureKind === "backfill") captureKind = "backfill";
      if (parts[i].row.hasPreview) hasPreview = true;
      if (parts[i].row.asOf && (!asOf || String(parts[i].row.asOf) < asOf)) asOf = parts[i].row.asOf;
    }
    snapshots.push({
      id: "combined:" + section + ":" + monthKey,
      tenantId: "combined",
      section: section,
      monthKey: monthKey,
      capturedAt: capturedAt,
      captureKind: captureKind,
      asOf: asOf,
      kpis: kpis,
      hasPreview: hasPreview,
    });
  }
  return { snapshots: snapshots, missingByMonth: missingByMonth };
}

export type MomPresentedDashboard = ReturnType<typeof dashboardPayload> & {
  combined?: boolean;
  missingSnapshotTenants?: string[];
};

export function presentMomDashboard(
  section: MomSection,
  snapshots: MomSnapshotRow[],
  selectedMonth: string,
  combined: boolean,
  missingTenants?: string[]
): MomPresentedDashboard {
  const payload = dashboardPayload({
    section: section,
    snapshots: snapshots,
    selectedMonth: selectedMonth,
  });
  if (!combined) return payload;
  return Object.assign({}, payload, {
    combined: true,
    canBackfill: false,
    missingSnapshotTenants: missingTenants || [],
    customer: { displayLabel: ALL_TENANTS_LABEL },
  });
}

export function stripHighlightTenants(kpis: MomFrozenKpis): MomFrozenKpis {
  return {
    version: 1,
    asOf: kpis.asOf,
    cards: kpis.cards,
    highlights: (kpis.highlights || []).map(function (row) {
      return { name: row.name, value: row.value, format: row.format };
    }),
  };
}
