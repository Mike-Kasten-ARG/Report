export const COVER_WEEKS = 4;
export const DEMAND_WEEKS = 12;
export const DONUT_SLICE_MAX = 8;
export const VARIABLE_PEAK_RATIO = 3;
export const VARIABLE_MAX_WEEKS_SOLD = 3;

export const LACKING_RULE =
  "Need = peak weekly demand × 4 cover weeks. Short = max(0, need − on hand − on PO − inbound transfers). Peak/avg weekly demand is company shipped qty from invoices over the last 12 weeks (not in the inventory extract). Unit cost is C2 cost WH01, else stock value ÷ on hand.";

export const GMROI_RULE =
  "SKU/filter GMROI and turns use the as-of inventory extract plus the last 12 invoice weeks (same window as Overview). Turns = (12-week LINE.EXT × 52/12) / stock value — same formula as Inventory Analysis — Turnover. Annualized GMROI = (12-week LINE.NET.GP$ × 52/12) / stock value, which equals GM% × turns. 12-week GMROI = LINE.NET.GP$ / stock value (not annualized; same shape as GL Dash GMROI, which is YTD GL gross profit / GL inventory at company grain). Implied COGS = LINE.EXT − LINE.NET.GP$. DIO = 365 / sales turns. Year/month sidebar is ignored.";

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export function parseCsvList(searchParams: URLSearchParams, key: string) {
  const out: string[] = [];
  const all = searchParams.getAll(key);
  for (let i = 0; i < all.length; i++) {
    const chunks = String(all[i] || "").split(",");
    for (let j = 0; j < chunks.length; j++) {
      const t = chunks[j].trim();
      if (t && t !== "all" && out.indexOf(t) < 0) out.push(t);
    }
  }
  return out;
}

export type InventoryQuery = {
  products: string[];
  ranks: string[];
  warehouses: string[];
  lines: string[];
  vendors: string[];
  demand: string | null;
  valueAnalysis: string | null;
  companyTag?: string | null;
};

export function parseInventoryQuery(request: Request): InventoryQuery {
  const { searchParams } = new URL(request.url);
  const products = parseCsvList(searchParams, "product");
  const product = emptyToNull(searchParams.get("prod"));
  if (product && products.indexOf(product) < 0) products.push(product);
  return {
    products: products,
    ranks: parseCsvList(searchParams, "rank"),
    warehouses: parseCsvList(searchParams, "warehouse"),
    lines: parseCsvList(searchParams, "line"),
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
