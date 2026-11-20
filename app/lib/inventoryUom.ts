import { getSql } from "./db";
import { formatWithUnit } from "./format/display";
import { resolveScopedTenantTags } from "./tenantScopeQuery";

export type InventoryUom = {
  stockUom: string;
  pricingUom: string;
};

const UOM_ALIAS: Record<string, string> = {
  EA: "EA",
  EACH: "EA",
  E: "EA",
  C: "C",
  CWT: "C",
  M: "M",
  THOU: "M",
  THOUSAND: "M",
};

export function normalizeUom(value: unknown): string {
  const raw = String(value == null ? "" : value).trim().toUpperCase();
  if (!raw) return "";
  return UOM_ALIAS[raw] || raw;
}

export function pricingUnitFactor(uom: unknown): number | null {
  const unit = normalizeUom(uom);
  if (unit === "M") return 1000;
  if (unit === "C") return 100;
  if (unit === "EA") return 1;
  return null;
}

/**
 * When Inform omits PRICE.PER.UOM, recover M / C / EA from the inventory identity
 * stock_value ≈ on_hand × unit_cost ÷ factor.
 */
export function inferPricingUom(oh: number, value: number, unitCost: number): string {
  if (!(oh > 0) || !(unitCost > 0) || !Number.isFinite(value)) return "";
  const candidates = [
    { uom: "M", factor: 1000 },
    { uom: "C", factor: 100 },
    { uom: "EA", factor: 1 },
  ];
  let best = "";
  let bestErr = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const expected = (oh * unitCost) / candidates[i].factor;
    const err = Math.abs(value - expected);
    if (err < bestErr) {
      bestErr = err;
      best = candidates[i].uom;
    }
  }
  const tol = Math.max(0.02 * Math.abs(value), 0.51);
  return bestErr <= tol ? best : "";
}

export function resolveInventoryUom(
  source: { stockUom?: string; pricingUom?: string } | undefined,
  numbers?: { oh?: number; value?: number; unitCost?: number }
): InventoryUom {
  const inferred = numbers
    ? inferPricingUom(Number(numbers.oh || 0), Number(numbers.value || 0), Number(numbers.unitCost || 0))
    : "";
  const stockUom = normalizeUom(source && source.stockUom) || "EA";
  const pricingUom = normalizeUom(source && source.pricingUom) || inferred || stockUom;
  return { stockUom: stockUom, pricingUom: pricingUom };
}

function uomMapKey(tenant: unknown, prod: unknown): string {
  const p = String(prod == null ? "" : prod).trim();
  const t = String(tenant == null ? "" : tenant).trim();
  return t ? t + "\t" + p : p;
}

export function applyUomRows(
  map: Record<string, InventoryUom>,
  rows: Array<{ tenant?: string; prod?: string; stockUom?: string; pricingUom?: string }>
): void {
  for (let i = 0; i < rows.length; i++) {
    const prod = String(rows[i].prod == null ? "" : rows[i].prod).trim();
    if (!prod) continue;
    const key = uomMapKey(rows[i].tenant, prod);
    const stockUom = normalizeUom(rows[i].stockUom);
    const pricingUom = normalizeUom(rows[i].pricingUom);
    const prev = map[key] || { stockUom: "", pricingUom: "" };
    map[key] = {
      stockUom: stockUom || prev.stockUom,
      pricingUom: pricingUom || prev.pricingUom,
    };
  }
}

export function uomForProduct(
  map: Record<string, InventoryUom>,
  prod: string,
  numbers?: { oh?: number; value?: number; unitCost?: number },
  tenant?: string
): InventoryUom {
  const keyed = map[uomMapKey(tenant, prod)];
  return resolveInventoryUom(keyed || map[String(prod || "").trim()], numbers);
}

export function formatInventoryMeasure(text: unknown, unit: unknown): string {
  return formatWithUnit(text, unit);
}

/** Subtle note for a dollar total when unit cost is not per stock UOM. */
export function inventoryCostBasisNote(pricingUom: unknown, stockUom: unknown): string {
  const price = normalizeUom(pricingUom);
  const stock = normalizeUom(stockUom);
  if (!price || !stock || price === stock) return "";
  return "cost per " + price;
}

export async function loadInventoryUomMap(
  companyTag?: string | null,
  scopeOpts?: { companyTag?: string | null; tenantTags?: string[] | null; tenantScope?: { tenantTags?: string[] | null } | null } | null
): Promise<Record<string, InventoryUom>> {
  try {
    const sql = getSql();
    const tenantTags = resolveScopedTenantTags(Object.assign({ companyTag: companyTag }, scopeOpts || {}));
    const tag = companyTag == null ? null : String(companyTag);
    const [quoteRows, soRows] = await Promise.all([
      sql`
        SELECT DISTINCT ON (TRIM(d.tenant_id::text), TRIM(d.prod))
          TRIM(d.tenant_id::text) as tenant,
          TRIM(d.prod) as prod,
          NULLIF(TRIM(d.uom), '') as stock_uom,
          NULLIF(TRIM(d.price_per_uom), '') as pricing_uom
        FROM public.nte_quotes_d d
        WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
          AND NULLIF(TRIM(d.prod), '') IS NOT NULL
        ORDER BY TRIM(d.tenant_id::text), TRIM(d.prod), d.loaded_at DESC NULLS LAST
      `,
      sql`
        SELECT DISTINCT ON (TRIM(d.tenant_id::text), TRIM(d."PROD"))
          TRIM(d.tenant_id::text) as tenant,
          TRIM(d."PROD") as prod,
          NULLIF(TRIM(d."UOM"), '') as stock_uom,
          NULLIF(TRIM(d."PRICE.PER.UOM"), '') as pricing_uom
        FROM public.nte_so_d d
        WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
          AND NULLIF(TRIM(d."PROD"), '') IS NOT NULL
        ORDER BY TRIM(d.tenant_id::text), TRIM(d."PROD"), d.loaded_at DESC NULLS LAST
      `,
    ]);
    const map: Record<string, InventoryUom> = {};
    applyUomRows(
      map,
      (quoteRows || []).map(function (row: { tenant?: unknown; prod?: unknown; stock_uom?: unknown; pricing_uom?: unknown }) {
        return { tenant: String(row.tenant || ""), prod: String(row.prod || ""), stockUom: String(row.stock_uom || ""), pricingUom: String(row.pricing_uom || "") };
      })
    );
    applyUomRows(
      map,
      (soRows || []).map(function (row: { tenant?: unknown; prod?: unknown; stock_uom?: unknown; pricing_uom?: unknown }) {
        return { tenant: String(row.tenant || ""), prod: String(row.prod || ""), stockUom: String(row.stock_uom || ""), pricingUom: String(row.pricing_uom || "") };
      })
    );
    return map;
  } catch {
    return {};
  }
}
