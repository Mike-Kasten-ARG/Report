import { getSql } from "../../lib/db";
import { parseYearMonthForApi, resolveDemoVendorFilter } from "../../lib/demo/resolveIdentityFilter";
import { querySalesmanScope, requireApiTenantScope } from "../../lib/tenant-scope";
import { attachTenantFields, nteScopeFrag, nteTenantFrag, scopedSql } from "../../lib/scope-sql";
import { demoJson } from "../../lib/demo/session";
import { scaleGp, scaleMoney } from "../../lib/whatIf/apply";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";
import { restateUnits } from "../../lib/whatIf/restate";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RANK_BY = ["sales", "units", "hits", "gp", "gpPct"];

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

function num(value: unknown) {
  return Number(value) || 0;
}

function labels(rows: any[], key: string) {
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = String(rows[i][key] || "").trim();
    if (label) out.push(label);
  }
  return out;
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const companyTag = scope.primary.tag;
    const sql = scopedSql(getSql() as any);
    const { searchParams } = new URL(request.url);
    const { startDate, endDate, salesman, branch, productLine, priceGroup } = await parseYearMonthForApi(
      request,
      undefined,
      querySalesmanScope(scope),
      companyTag,
      scope
    );
    const byRaw = emptyToNull(searchParams.get("by")) || "sales";
    const by = RANK_BY.indexOf(byRaw) >= 0 ? byRaw : "sales";
    const dir = searchParams.get("dir") === "asc" ? "asc" : "desc";
    const vendor = await resolveDemoVendorFilter(emptyToNull(searchParams.get("vendor")), companyTag);
    const rawLimit = parseInt(searchParams.get("limit") || "25", 10);
    const limit = Math.max(1, Math.min(Number.isNaN(rawLimit) ? 25 : rawLimit, 50));

    const [ranked, lineRows, groupRows, vendorRows] = await Promise.all([
      sql`
        SELECT
          x.tenant_tag,
          x.product,
          x.description,
          x.product_line,
          x.price_group,
          x.vendor,
          x.sales,
          x.units,
          x.hits,
          x.gp,
          CASE WHEN x.sales > 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.product,
            MAX(line.description) as description,
            MAX(line.product_line) as product_line,
            MAX(line.price_group) as price_group,
            MAX(line.vendor) as vendor,
            COALESCE(SUM(line.sales), 0) as sales,
            COALESCE(SUM(line.units), 0) as units,
            COUNT(DISTINCT line.invoice_num) as hits,
            COALESCE(SUM(line.gp), 0) as gp
          FROM (
            SELECT
              TRIM(d.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
              COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '') as description,
              COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as product_line,
              COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown') as price_group,
              COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') as vendor,
              NULLIF(TRIM(d."INVOICE#"), '') as invoice_num,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(
                NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric,
                NULLIF(REPLACE(REPLACE(TRIM(d."ORIG.ORD.QTY"), ',', ''), ' ', ''), '')::numeric,
                0
              ) as units,
              COALESCE(
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
                0
              ) as gp
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND ${nteTenantFrag("d", scope)}
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              AND (${vendor}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown')) = LOWER(${vendor}))
          ) line
          GROUP BY line.tenant_tag, line.product
        ) x
        WHERE (${by}::text IS DISTINCT FROM 'gpPct' OR x.sales >= 1000)
          AND (
            ${dir}::text IS DISTINCT FROM 'asc'
            OR CASE
              WHEN ${by} = 'units' THEN x.units
              WHEN ${by} = 'hits' THEN x.hits::numeric
              WHEN ${by} = 'gp' THEN ABS(x.gp)
              WHEN ${by} = 'gpPct' THEN x.sales
              ELSE x.sales
            END > 0
          )
        ORDER BY
          (CASE WHEN ${dir} = 'asc' THEN -1 ELSE 1 END) * (
            CASE
              WHEN ${by} = 'units' THEN x.units
              WHEN ${by} = 'hits' THEN x.hits::numeric
              WHEN ${by} = 'gp' THEN x.gp
              WHEN ${by} = 'gpPct' THEN CASE WHEN x.sales > 0 THEN x.gp / x.sales ELSE 0 END
              ELSE x.sales
            END
          ) DESC NULLS LAST,
          (CASE WHEN ${dir} = 'asc' THEN 1 ELSE -1 END) * x.sales ASC
        LIMIT ${limit}
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown') as label
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND ${nteTenantFrag("d", scope)}
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        ORDER BY label
        LIMIT 400
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown') as label
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND ${nteTenantFrag("d", scope)}
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        ORDER BY label
        LIMIT 400
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') as label
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND ${nteTenantFrag("d", scope)}
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        ORDER BY label
        LIMIT 400
      `,
    ]);

    const scales = await loadWhatIfScales(request);
    return demoJson({
      by,
      dir,
      products: ranked.map((r: any) => {
        const actualSales = num(r.sales);
        const actualGp = num(r.gp);
        const sales = scales ? scaleMoney(actualSales, scales.window.salesFactor) : actualSales;
        const gp = scales ? scaleGp(actualSales, actualGp, scales.window) : actualGp;
        return attachTenantFields(scope, String(r.tenant_tag || ""), {
          product: String(r.product || "Unknown"),
          description: String(r.description || ""),
          productLine: String(r.product_line || "Unknown"),
          priceGroup: String(r.price_group || "Unknown"),
          vendor: String(r.vendor || "Unknown"),
          sales: sales,
          units: restateUnits(num(r.units), scales),
          hits: num(r.hits),
          gp: gp,
          gpPct: scales ? (sales ? Math.round((gp / sales) * 1000) / 10 : 0) : num(r.gp_pct),
        });
      }),
      productLines: labels(lineRows, "label"),
      priceGroups: labels(groupRows, "label"),
      vendors: labels(vendorRows, "label"),
    });
  } catch (e: any) {
    return internalErrorResponse(e, "top-products");
  }
}
