/**
 * Shared Product Line / Price Group dimension filters.
 *
 * URL params (csv, same pattern as inventory `line` / GL `group`):
 *   productLine  — nte_invoice_d."PROD.LINE" (also reads legacy `line`)
 *   priceGroup   — nte_invoice_d."PRICE.GROUP"
 *
 * Neon SQL (csv is null when unset). Line alias `d`:
 *   AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
 *   AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
 *
 * Header alias `h` (invoice has at least one matching line):
 *   AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
 *     SELECT 1 FROM public.nte_invoice_d ddim
 *     WHERE ddim."INVOICE#" = h.invoice_num
 *       AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
 *       AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
 *       AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
 *       AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
 *   ))
 *
 * Non-sales / tax-credit lines: every nte_invoice_d sales/returns read also uses
 *   AND TRIM(alias."PROD") IS DISTINCT FROM 'SP'
 * (exact match on quoted "PROD" — see invoiceDetailSalesFilter.ts).
 */

export type CsvSearchParams = {
  getAll(name: string): string[];
  get?(name: string): string | null;
};

export function parseCsvList(searchParams: CsvSearchParams, key: string): string[] {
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

export function mergeCsvLists(searchParams: CsvSearchParams, keys: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const part = parseCsvList(searchParams, keys[i]);
    for (let j = 0; j < part.length; j++) {
      if (out.indexOf(part[j]) < 0) out.push(part[j]);
    }
  }
  return out;
}

export function csvOrNull(values: string[]): string | null {
  return values.length ? values.join(",") : null;
}

export type DimensionFilters = {
  productLines: string[];
  priceGroups: string[];
  productLine: string | null;
  priceGroup: string | null;
};

export function parseDimensionFilters(searchParams: CsvSearchParams): DimensionFilters {
  const productLines = mergeCsvLists(searchParams, ["productLine", "line"]);
  const priceGroups = parseCsvList(searchParams, "priceGroup");
  return {
    productLines: productLines,
    priceGroups: priceGroups,
    productLine: csvOrNull(productLines),
    priceGroup: csvOrNull(priceGroups),
  };
}

export function setCsvParam(params: URLSearchParams, key: string, values: string[]) {
  params.delete(key);
  if (values.length) params.set(key, values.join(","));
}