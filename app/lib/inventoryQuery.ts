import { mergeCsvLists, parseCsvList } from "./dimensionFilters";
import { splitTenantQualifiedFilter } from "./tenantQualifiedFilter";

export const COVER_WEEKS = 4;
export const DEMAND_WEEKS = 12;
export const DONUT_SLICE_MAX = 8;
export const VARIABLE_PEAK_RATIO = 3;
export const VARIABLE_MAX_WEEKS_SOLD = 3;

export const LACKING_RULE =
  "Need is peak weekly demand × 4 cover weeks. Short is need minus on hand, on PO, and inbound transfers (not below zero). Peak and average weekly demand come from the last 12 weeks of shipments. Unit cost is warehouse 1 cost, or stock value ÷ on hand.";

export const GMROI_RULE =
  "GMROI and turns use the current inventory snapshot plus the last 12 invoice weeks (same window as Overview). Turns = (12-week sales × 52/12) ÷ stock value. Annualized GMROI = (12-week gross profit × 52/12) ÷ stock value, which equals GM% × turns. 12-week GMROI is gross profit ÷ stock value (not annualized). Days inventory outstanding is 365 ÷ sales turns. Year and month filters do not apply.";

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

function bareSku(raw: string | null | undefined) {
  const parts = splitTenantQualifiedFilter(raw);
  return parts.value || "";
}

/** `prod` is the Product 360 drillthrough key. The inventory pages also read `product`. */
export function mergeProductParams(products: string[], prod: string | null | undefined) {
  const next: string[] = [];
  const listed = Array.isArray(products) ? products : [];
  for (let i = 0; i < listed.length; i++) {
    const sku = bareSku(listed[i]);
    if (sku && next.indexOf(sku) < 0) next.push(sku);
  }
  const fromProd = bareSku(prod);
  if (fromProd && next.indexOf(fromProd) < 0) next.push(fromProd);
  return next;
}

export { parseCsvList } from "./dimensionFilters";

export type InventoryQuery = {
  products: string[];
  ranks: string[];
  warehouses: string[];
  lines: string[];
  priceGroups: string[];
  vendors: string[];
  demand: string | null;
  valueAnalysis: string | null;
  companyTag?: string | null;
  tenantTags?: string[] | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
};

export function parseInventoryQuery(request: Request): InventoryQuery {
  const { searchParams } = new URL(request.url);
  const products = mergeProductParams(parseCsvList(searchParams, "product"), searchParams.get("prod"));
  return {
    products: products,
    ranks: parseCsvList(searchParams, "rank"),
    warehouses: parseCsvList(searchParams, "warehouse"),
    lines: mergeCsvLists(searchParams, ["productLine", "line"]),
    priceGroups: parseCsvList(searchParams, "priceGroup"),
    vendors: parseCsvList(searchParams, "vendor"),
    demand: emptyToNull(searchParams.get("demand")),
    valueAnalysis: emptyToNull(searchParams.get("valueAnalysis")),
  };
}

export function matchesList(value: string, selected: string[]) {
  if (!selected.length) return true;
  return selected.indexOf(value) >= 0;
}

export function uniqueSorted(values: string[]) {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = String(values[i] || "").trim();
    if (v && out.indexOf(v) < 0) out.push(v);
  }
  out.sort();
  return out;
}

export function listLabel(selected: string[], allLabel: string, noun: string) {
  if (!selected.length) return allLabel;
  if (selected.length === 1) return selected[0];
  if (selected.length === 2) return selected[0] + ", " + selected[1];
  return selected.length + " " + noun;
}

export function demandTypeOf(avgWeekly: number, peakWeekly: number, weeksSold: number) {
  if (!(avgWeekly > 0)) return "No Demand";
  if (peakWeekly >= VARIABLE_PEAK_RATIO * avgWeekly || weeksSold <= VARIABLE_MAX_WEEKS_SOLD) {
    return "Variable Demand";
  }
  return "Uniform Demand";
}

export const DEMAND_TYPE_NOTE =
  "Demand type is SKU-level from last 12 invoice weeks: No Demand if 12-week average weekly units ≤ 0; Variable Demand if peak week ≥ 3× that average or sold in 3 or fewer of the 12 weeks; Uniform Demand otherwise.";

export const DEMAND_RULE =
  "Uniform if sold in 4+ of last 12 invoice weeks and peak < 3× 12-week average; else Variable if any demand; else No Demand";

export function groupTopN(rows: { label: string; value: number }[], n: number) {
  const sorted = rows.slice().sort((a, b) => b.value - a.value);
  const top: { label: string; value: number }[] = [];
  for (let i = 0; i < sorted.length && i < n; i++) top.push(sorted[i]);
  let other = 0;
  for (let i = n; i < sorted.length; i++) other += sorted[i].value;
  if (other > 0) top.push({ label: "Other", value: other });
  return top;
}

/** Sum duplicate labels, then keep only slices with a positive value. */
export function aggregateLabeledValues(rows: { label: string; value: number }[]) {
  const map: Record<string, number> = {};
  const labels: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = rows[i].label || "Unknown";
    const value = Number(rows[i].value) || 0;
    if (!map[label]) {
      map[label] = 0;
      labels.push(label);
    }
    map[label] += value;
  }
  const slices: { label: string; value: number }[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (map[labels[i]] > 0) slices.push({ label: labels[i], value: map[labels[i]] });
  }
  return slices;
}

/** Labels that own their own donut slice. "Other" is the remainder, not a vendor. */
export function namedDonutLabels(rows: { label: string; value: number }[], n?: number) {
  const grouped = groupTopN(aggregateLabeledValues(rows), n != null ? n : DONUT_SLICE_MAX);
  const named: string[] = [];
  for (let i = 0; i < grouped.length; i++) {
    if (grouped[i].label !== "Other") named.push(grouped[i].label);
  }
  return named;
}
