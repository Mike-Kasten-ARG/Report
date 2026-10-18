/**
 * Server-only Demo product-line invert. Keep SQL / session out of
 * productLineAlias.ts so client overlay.ts can import the forward alias.
 */
import {
  bindProductLineAliasMap,
  buildProductLineAliasMap,
} from "./productLineAlias";
import { getSql } from "../db";
import { sessionDemoEnabled } from "./session";

export async function loadProductLineCandidates(companyTag?: string | null): Promise<string[]> {
  const sql = getSql();
  const tag = companyTag == null ? null : companyTag;
  const [lineRows, groupRows] = await Promise.all([
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown') as label
      FROM public.nte_invoice_d d
      WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND (${tag}::text IS NULL OR TRIM(d.tenant_id::text) = ${tag})
      ORDER BY 1
    `,
  ]);
  const out: string[] = [];
  const seen: Record<string, true> = {};
  const rows = (Array.isArray(lineRows) ? lineRows : []).concat(Array.isArray(groupRows) ? groupRows : []);
  for (let i = 0; i < rows.length; i++) {
    const label = String((rows[i] && (rows[i] as { label?: unknown }).label) || "").trim();
    const k = label.toLowerCase();
    if (!label || seen[k]) continue;
    seen[k] = true;
    out.push(label);
  }
  return out;
}

function requestHasProductLineParam(request: Request): boolean {
  try {
    const params = new URL(request.url).searchParams;
    return !!(params.get("productLine") || params.get("line") || params.get("priceGroup"));
  } catch {
    return false;
  }
}

/** Bind alias→real map for this Demo request so parseYearMonth can invert. */
export async function bindDemoProductLineRequest(
  request: Request,
  companyTag?: string | null,
  demoEnabled?: boolean
) {
  if (!requestHasProductLineParam(request)) return;
  const demo = demoEnabled == null ? await sessionDemoEnabled() : !!demoEnabled;
  if (!demo) return;
  const candidates = await loadProductLineCandidates(companyTag == null ? null : companyTag);
  bindProductLineAliasMap(buildProductLineAliasMap(candidates));
}
