import { getSql } from "../../lib/db";
import { parseYearMonthForApi } from "../../lib/demo/resolveIdentityFilter";
import { ytdLytdWindow } from "../../lib/years";
import { querySalesmanScope, requireApiTenantScope } from "../../lib/tenant-scope";
import { attachTenantFields, nteScopeFrag, nteTenantFrag, scopedSql } from "../../lib/scope-sql";
import { demoJson } from "../../lib/demo/session";
import { scaleGp, scaleMoney } from "../../lib/whatIf/apply";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RANK_BY = ["sales", "growth", "gp", "gpPct"];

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
    const { startDate, endDate, salesman, branch, year, month, productLine, priceGroup } = await parseYearMonthForApi(
      request,
      undefined,
      querySalesmanScope(scope),
      companyTag,
      scope
    );
    const ytd = ytdLytdWindow(year, month);
    const ytdStart = ytd.ytdStart;
    const ytdEnd = ytd.ytdEnd;
    const lytdStart = ytd.lytdStart;
    const lytdEnd = ytd.lytdEnd;
    const byRaw = emptyToNull(searchParams.get("custBy")) || "sales";
    const by = RANK_BY.indexOf(byRaw) >= 0 ? byRaw : "sales";
    const dir = searchParams.get("dir") === "asc" ? "asc" : "desc";
    const category = emptyToNull(searchParams.get("category"));
    const custState = emptyToNull(searchParams.get("custState"));
    const rawLimit = parseInt(searchParams.get("limit") || "12", 10);
    const limit = Math.max(1, Math.min(Number.isNaN(rawLimit) ? 12 : rawLimit, 25));

    const ranked =
      by === "growth"
        ? await sql`
            SELECT
              x.tenant_tag,
              x.cust,
              x.name,
              x.category,
              x.state,
              x.sales,
              x.previous,
              x.gp,
              x.invoices,
              (x.sales - x.previous) as growth,
              CASE WHEN x.previous > 0 THEN ROUND(((x.sales - x.previous) / x.previous) * 100, 1) ELSE NULL END as growth_pct,
              CASE WHEN x.sales > 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
            FROM (
              SELECT
                line.tenant_tag,
                line.cust,
                MAX(line.name) as name,
                MAX(line.category) as category,
                MAX(line.state) as state,
                COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
                COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) as previous,
                COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
                COUNT(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN 1 END) as invoices
              FROM (
                SELECT
                  TRIM(h.tenant_id::text) as tenant_tag,
                  COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
                  COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
                  COALESCE(NULLIF(TRIM(h.cust_type), ''), 'Unknown') as category,
                  COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') as state,
                  h.inv_date::date as inv_date,
                  COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
                  COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp
                FROM public.nte_invoice_h h
                WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date IS NOT NULL
                  AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
                  AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
                  AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
                  AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
                    SELECT 1 FROM public.nte_invoice_d ddim
                    WHERE ddim."INVOICE#" = h.invoice_num
                    AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
                    AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                      AND ${nteTenantFrag("ddim", scope)}
                      AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                      AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
                  ))
                  AND (${category}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_type), ''), 'Unknown')) = LOWER(${category}))
                  AND (${custState}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown')) = LOWER(${custState}))
              ) line
              GROUP BY line.tenant_tag, line.cust
            ) x
            WHERE (x.sales - x.previous) <> 0
            ORDER BY
              (CASE WHEN ${dir} = 'asc' THEN -1 ELSE 1 END) * (x.sales - x.previous) DESC NULLS LAST,
              (CASE WHEN ${dir} = 'asc' THEN 1 ELSE -1 END) * x.sales ASC
            LIMIT ${limit}
          `
        : await sql`
            SELECT
              x.tenant_tag,
              x.cust,
              x.name,
              x.category,
              x.state,
              x.sales,
              0 as previous,
              x.gp,
              x.invoices,
              0 as growth,
              NULL as growth_pct,
              CASE WHEN x.sales > 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
            FROM (
              SELECT
                line.tenant_tag,
                line.cust,
                MAX(line.name) as name,
                MAX(line.category) as category,
                MAX(line.state) as state,
                COALESCE(SUM(line.sales), 0) as sales,
                COALESCE(SUM(line.gp), 0) as gp,
                COUNT(*) as invoices
              FROM (
                SELECT
                  TRIM(h.tenant_id::text) as tenant_tag,
                  COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
                  COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
                  COALESCE(NULLIF(TRIM(h.cust_type), ''), 'Unknown') as category,
                  COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') as state,
                  COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
                  COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp
                FROM public.nte_invoice_h h
                WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
                  AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
                  AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
                  AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
                    SELECT 1 FROM public.nte_invoice_d ddim
                    WHERE ddim."INVOICE#" = h.invoice_num
                    AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
                    AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                      AND ${nteTenantFrag("ddim", scope)}
                      AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                      AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
                  ))
                  AND (${category}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.cust_type), ''), 'Unknown')) = LOWER(${category}))
                  AND (${custState}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown')) = LOWER(${custState}))
              ) line
              GROUP BY line.tenant_tag, line.cust
            ) x
            WHERE (${by}::text IS DISTINCT FROM 'gpPct' OR x.sales >= 1000)
              AND (
                ${dir}::text IS DISTINCT FROM 'asc'
                OR CASE
                  WHEN ${by} = 'gp' THEN ABS(x.gp)
                  WHEN ${by} = 'gpPct' THEN x.sales
                  ELSE x.sales
                END > 0
              )
            ORDER BY
              (CASE WHEN ${dir} = 'asc' THEN -1 ELSE 1 END) * (
                CASE
                  WHEN ${by} = 'gp' THEN x.gp
                  WHEN ${by} = 'gpPct' THEN CASE WHEN x.sales > 0 THEN x.gp / x.sales ELSE 0 END
                  ELSE x.sales
                END
              ) DESC NULLS LAST,
              (CASE WHEN ${dir} = 'asc' THEN 1 ELSE -1 END) * x.sales ASC
            LIMIT ${limit}
          `;

    const [categoryRows, stateRows] = await Promise.all([
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_type), ''), 'Unknown') as label
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
            SELECT 1 FROM public.nte_invoice_d ddim
            WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("ddim", scope)}
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
          ))
        ORDER BY label
        LIMIT 200
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') as label
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
            SELECT 1 FROM public.nte_invoice_d ddim
            WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("ddim", scope)}
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
          ))
        ORDER BY label
        LIMIT 100
      `,
    ]);

    const scales = await loadWhatIfScales(request);
    return demoJson({
      by,
      dir,
      vsLabel: ytd.vsLabel,
      customers: ranked.map((r: any) => {
        const growthMode = by === "growth";
        const currentSlice = growthMode ? scales && scales.ytd : scales && scales.window;
        const actualSales = num(r.sales);
        const actualGp = num(r.gp);
        const sales = currentSlice ? scaleMoney(actualSales, currentSlice.salesFactor) : actualSales;
        const previous = scales && growthMode ? scaleMoney(num(r.previous), scales.lytd.salesFactor) : num(r.previous);
        const gp = currentSlice ? scaleGp(actualSales, actualGp, currentSlice) : actualGp;
        const growth = scales && growthMode ? Math.round((sales - previous) * 100) / 100 : num(r.growth);
        const growthPct =
          scales && growthMode
            ? previous
              ? Math.round(((sales - previous) / previous) * 1000) / 10
              : null
            : r.growth_pct == null
              ? null
              : num(r.growth_pct);
        return attachTenantFields(scope, String(r.tenant_tag || ""), {
          cust: String(r.cust || "Unknown"),
          name: String(r.name || r.cust || "Unknown"),
          category: String(r.category || "Unknown"),
          state: String(r.state || "Unknown"),
          sales: sales,
          previous: previous,
          growth: growth,
          growthPct: growthPct,
          gp: gp,
          gpPct: scales ? (sales ? Math.round((gp / sales) * 1000) / 10 : 0) : num(r.gp_pct),
          invoices: num(r.invoices),
        });
      }),
      categories: labels(categoryRows, "label"),
      states: labels(stateRows, "label"),
    });
  } catch (e: any) {
    return internalErrorResponse(e, "top-customers");
  }
}
