import { fmtTurns } from "./inventoryRatios";

export type InventoryOverviewRatioCardView =
  | { kind: "skeleton" }
  | { kind: "error" }
  | { kind: "values"; gmroi: string; turns: string };

export type InventoryOverviewRatioExtras = {
  slicesFailed?: boolean;
};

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
  failed: boolean;
};

/**
 * Core first-paint sums every 12-week invoice line for the tenant. The settled
 * Overview / GMROI page ratios only count products that have inventory cells.
 * Hold the cards until that SKU-bundle payload is in.
 */
function ratioKpis(
  data:
    | {
        kpis?: {
          gmroi?: number | null;
          gmroiInfinite?: boolean | null;
          turns?: number | null;
          turnsInfinite?: boolean | null;
        } | null;
      }
    | null
    | undefined
) {
  return (data && data.kpis) || {};
}

/** True when slices (or a cached full payload) already painted real ratio figures. */
export function inventoryOverviewRatioHasValues(
  data: Parameters<typeof ratioKpis>[0]
): boolean {
  const kpis = ratioKpis(data);
  return (
    kpis.gmroi != null ||
    kpis.gmroiInfinite === true ||
    kpis.turns != null ||
    kpis.turnsInfinite === true
  );
}

export function inventoryOverviewRatioCardsReady(
  data: { partial?: string | null } | null | undefined,
  extras?: InventoryOverviewRatioExtras
): boolean {
  if (!data) return false;
  if (extras && extras.slicesFailed) return true;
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
  } | null | undefined,
  extras?: InventoryOverviewRatioExtras
): InventoryOverviewRatioCardView {
  const settled = data && data.partial !== "core" && inventoryOverviewRatioHasValues(data);
  if (settled) {
    const kpis = ratioKpis(data);
    return {
      kind: "values",
      gmroi: fmtTurns(kpis.gmroi ?? null, Boolean(kpis.gmroiInfinite)),
      turns: fmtTurns(kpis.turns ?? null, Boolean(kpis.turnsInfinite)),
    };
  }
  if (extras && extras.slicesFailed) return { kind: "error" };
  if (!inventoryOverviewRatioCardsReady(data, extras)) return { kind: "skeleton" };
  const kpis = ratioKpis(data);
  return {
    kind: "values",
    gmroi: fmtTurns(kpis.gmroi ?? null, Boolean(kpis.gmroiInfinite)),
    turns: fmtTurns(kpis.turns ?? null, Boolean(kpis.turnsInfinite)),
  };
}

export function inventoryOverviewRatioKpiCards(
  data: Parameters<typeof inventoryOverviewRatioCardView>[0],
  extras?: InventoryOverviewRatioExtras
): InventoryOverviewRatioKpiCard[] {
  const view = inventoryOverviewRatioCardView(data, extras);
  return INVENTORY_OVERVIEW_RATIO_KPI.map(function (spec) {
    return {
      key: spec.key,
      title: spec.title,
      subtitle: spec.subtitle,
      metric: spec.metric,
      value: view.kind === "values" ? view[spec.key] : "",
      valuePending: view.kind === "skeleton",
      failed: view.kind === "error",
    };
  });
}
