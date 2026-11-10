import { fmtTurns } from "./inventoryRatios";

export type InventoryOverviewRatioCardView =
  | { kind: "skeleton" }
  | { kind: "values"; gmroi: string; turns: string };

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
