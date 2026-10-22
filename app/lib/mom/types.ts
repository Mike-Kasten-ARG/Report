export const MOM_SECTIONS = ["ar", "ap", "inventory"] as const;

export type MomSection = (typeof MOM_SECTIONS)[number];

export type MomCaptureKind = "auto" | "backfill";

export type MomValueFormat = "money" | "count" | "pct" | "qty" | "weeks";

export type MomKpiCard = {
  key: string;
  label: string;
  value: number | null;
  format: MomValueFormat;
  group: string;
  locked?: boolean;
  lockReason?: string;
};

export type MomHighlight = {
  name: string;
  value: number;
  format: MomValueFormat;
  /** Combined only: source tenant tag (CPG / BF). */
  tenant?: string;
};

export type MomFrozenKpis = {
  version: 1;
  asOf: string | null;
  cards: MomKpiCard[];
  highlights: MomHighlight[];
};

export type MomSnapshotRow = {
  id: string;
  tenantId: string;
  section: MomSection;
  monthKey: string;
  capturedAt: string;
  captureKind: MomCaptureKind;
  asOf: string | null;
  kpis: MomFrozenKpis;
  hasPreview: boolean;
};

export type MomTrendPoint = {
  monthKey: string;
  label: string;
  value: number | null;
  locked?: boolean;
  lockReason?: string;
};

export type MomTrendSeries = {
  key: string;
  label: string;
  format: MomValueFormat;
  points: MomTrendPoint[];
};

export function isMomSection(value: unknown): value is MomSection {
  const key = String(value || "").trim();
  for (let i = 0; i < MOM_SECTIONS.length; i++) {
    if (MOM_SECTIONS[i] === key) return true;
  }
  return false;
}

export function tabIdForMomSection(section: MomSection): "ar-ap-dash" | "inventory-dash" {
  return section === "inventory" ? "inventory-dash" : "ar-ap-dash";
}

export function sectionTitle(section: MomSection) {
  if (section === "ar") return "AR";
  if (section === "ap") return "AP";
  return "Inventory";
}

export const MOM_TREND_KEYS: Record<MomSection, string[]> = {
  ar: ["openBalance", "overdueAmt", "overduePct", "onTimePct"],
  ap: ["openBalance", "overdueAmt", "paidAmt", "dso"],
  inventory: ["totalValue", "shortValue", "atRiskSkus", "totalOnHand"],
};
