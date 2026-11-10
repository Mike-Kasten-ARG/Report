import { fmtTurns } from "./inventoryRatios";

export type InventoryOverviewRatioCardView =
  | { kind: "skeleton" }
  | { kind: "values"; gmroi: string; turns: string };

export const INVENTORY_OVERVIEW_RATIO_KPI = [
  {
    key: "gmroi" as const,
    title: "GMROI (annualized)",
    subtitle: "12-week GP $ × 52/12 ÷ stock value",
    metric: "gmroi",
  },
  {
    key: "turns" as const,
    title: "Inventory turns",
    subtitle: "12-week sales $ × 52/12 ÷ stock value",
    metric: "invTurns",
  },
];

export type InventoryOverviewRatioKpiCard = {
  key: "gmroi" | "turns";
  title: string;
  subtitle: string;
  metric: string;
  value: string;
  valuePending: boolean;
};

/**
 * Core first-paint sums every 12-week invoice line for the tenant. The settled
 * Overview / GMROI page ratios only count products that have inventory cells.
 * Hold the cards until that SKU-bundle payload is in.
 */
export function inventoryOverviewRatioCardsReady(
  data: { partial?: string | null } | null | undefined
): boolean {
  if (!data) return false;
  return data.partial !== "core";
}

export function inventoryOverviewRatioCardView(
  data: {
    partial?: string | null;
    kpis?: {
      gmroi?: number | null;
      gmroiInfinite?: boolean | null;
      turns?: number | null;
      turnsInfinite?: boolean | null;
    } | null;
  } | null | undefined
): InventoryOverviewRatioCardView {
  if (!inventoryOverviewRatioCardsReady(data)) return { kind: "skeleton" };
  const kpis = (data && data.kpis) || {};
  return {
    kind: "values",
    gmroi: fmtTurns(kpis.gmroi ?? null, Boolean(kpis.gmroiInfinite)),
    turns: fmtTurns(kpis.turns ?? null, Boolean(kpis.turnsInfinite)),
  };
}

export function inventoryOverviewRatioKpiCards(
  data: Parameters<typeof inventoryOverviewRatioCardView>[0]
): InventoryOverviewRatioKpiCard[] {
  const view = inventoryOverviewRatioCardView(data);
  return INVENTORY_OVERVIEW_RATIO_KPI.map(function (spec) {
    return {
      key: spec.key,
      title: spec.title,
      subtitle: spec.subtitle,
      metric: spec.metric,
      value: view.kind === "values" ? view[spec.key] : "",
      valuePending: view.kind === "skeleton",
    };
  });
}
