import { getSql } from "./db";
import { DRILLDOWN_METRICS, EXPORT_ROW_MAX, emptyToNull } from "./drilldown";
import { sessionDemoEnabled } from "./demo/session";
import { displayFilterLabel, incomingDimensionLabels, incomingFilterLabel } from "./demo/incomingFilterLabel";
import { resolveDemoSkuFilter, resolveDemoVendorFilter } from "./demo/resolveIdentityFilter";
import { parseInvoiceYearMonth } from "./invoiceSalesmanResolve";
import { parseProductFilter } from "./productFilter";
import { salesmanByTenantUnnest, type TenantScope } from "./tenant-scope";
import { attachDrillTenant, withTenantColumn } from "./tenantScopeQuery";
import { requireScopeForRequest } from "./tenantScopeRequest";

const PAGE_SIZE_MAX = 100;

function grainFor(metric: string, product: string | null, vendor: string | null, invoice: string | null) {
  if (metric === "activeCustomers" || metric === "customers") return "customers";
  if (metric === "lines" || product || vendor || invoice) return "lines";
  return "invoices";
}

function metricTitle(metric: string) {
  return DRILLDOWN_METRICS[metric as keyof typeof DRILLDOWN_METRICS] || "Raw data";
}

function num(value: unknown) {
  return Number(value) || 0;
}

export async function loadInvoiceDrilldown(
  request: Request,
  options?: {
    allRows?: boolean;
    salesmanScope?: import("./auth/salesmanFilter").SalesmanScope | null;
    skuAlreadyDecoded?: boolean;
    scope?: TenantScope;
  }
) {
  const scope = await requireScopeForRequest(request, options && options.scope);
  const tenantTags = scope.tenantTags;
  const sm = salesmanByTenantUnnest(scope);
  const companyTag = scope.primary.tag;
  const sql = getSql();
  const { searchParams } = new URL(request.url);
  const demoMode = await sessionDemoEnabled();
  const sessionSalesmanScope = scope.mode === "combined" ? null : options && options.salesmanScope;
  const parsed = await parseInvoiceYearMonth(request, undefined, sessionSalesmanScope, {
    sql: sql,
    companyTag: companyTag,
    demoMode: demoMode,
    scope: scope,
  });
  const { startDate, endDate, salesman, branch, productLine, priceGroup } = parsed;
  const metric = emptyToNull(searchParams.get("metric")) || "invoices";
  const state = emptyToNull(searchParams.get("state"));
  const shipVia = emptyToNull(searchParams.get("shipVia"));
  const productRaw = parseProductFilter(searchParams).product;
  const product =
    productRaw && !(options && options.skuAlreadyDecoded)
      ? await resolveDemoSkuFilter(productRaw, companyTag)
      : productRaw;
  const vendorIncoming = incomingFilterLabel(searchParams, "vendor");
  const vendor = await resolveDemoVendorFilter(vendorIncoming, companyTag);
  const invoice = emptyToNull(searchParams.get("invoice"));
  const period = emptyToNull(searchParams.get("period"));
  const custIncoming = incomingFilterLabel(searchParams, "cust");
  const cust = emptyToNull(searchParams.get("cust"));
  const incomingDims = incomingDimensionLabels(searchParams);
  const rawPage = parseInt(searchParams.get("page") || "0", 10);
  const rawSize = parseInt(searchParams.get("pageSize") || "50", 10);
  const page = options?.allRows ? 0 : Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 0;
  const maxSize = options?.allRows ? EXPORT_ROW_MAX : PAGE_SIZE_MAX;
  const pageSize = options?.allRows
    ? EXPORT_ROW_MAX
    : Math.max(1, Math.min(Number.isNaN(rawSize) ? 50 : rawSize, maxSize));
  const offset = page * pageSize;
  const grain = grainFor(metric, product, vendor, invoice);
  const q = emptyToNull(searchParams.get("q"));
  const qClean = q ? q.replace(/[%_\\]/g, "").trim() : "";
  const qLike = qClean ? "%" + qClean + "%" : null;
  const voidedFlag = searchParams.get("voided") === "1" || metric === "voided" ? "1" : null;

  const filters: string[] = [];
  if (startDate) filters.push(`${startDate} to ${endDate}`);
  if (parsed.requestedSalesman || salesman) filters.push(`Salesman: ${parsed.requestedSalesman || salesman}`);
  if (branch) filters.push(`Branch: ${branch}`);
  if (productLine) filters.push(`Product Line: ${displayFilterLabel(incomingDims.productLine, productLine)}`);
  if (priceGroup) filters.push(`Price Group: ${displayFilterLabel(incomingDims.priceGroup, priceGroup)}`);
  if (state) filters.push(`State: ${state}`);
  if (shipVia) filters.push(`Ship via: ${shipVia}`);
  if (product) filters.push(`Product: ${displayFilterLabel(productRaw, product)}`);
  if (vendor) filters.push(`Vendor: ${displayFilterLabel(vendorIncoming, vendor)}`);
  if (invoice) filters.push(`Invoice: ${invoice}`);
  if (period) filters.push(`Period: ${period}`);
  if (cust) filters.push(`Customer: ${displayFilterLabel(custIncoming, cust)}`);
  if (qClean) filters.push("Search all records: " + qClean);
  if (voidedFlag) filters.push("Voided invoices (number ending in V)");

  if (grain === "customers") {
    const [totals, rows] = await Promise.all([
      sql`
          SELECT
            COUNT(DISTINCT (TRIM(h.tenant_id::text), NULLIF(TRIM(h.cust_num), ''))) as row_count,
            COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as revenue,
            COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
          FROM public.nte_invoice_h h
          WHERE 1=1
            AND (COALESCE(${voidedFlag}::text, '') <> '1' OR UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V')
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND NULLIF(TRIM(h.cust_num), '') IS NOT NULL
            AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(h.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            )
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND TRIM(ddim.tenant_id::text) = ANY(${tenantTags}::text[])
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
            AND (${state}::text IS NULL OR COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') = ${state})
            AND (${shipVia}::text IS NULL OR COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown') = ${shipVia})
            AND (${invoice}::text IS NULL OR TRIM(h.invoice_num) = ${invoice})
            AND (${cust}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${cust})
            AND (${period}::text IS NULL OR (
              CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(h.inv_date::date, 'YYYY') ELSE TO_CHAR(h.inv_date::date, 'YYYY-MM') END
            ) = ${period})
            AND (${qLike}::text IS NULL OR h.invoice_num ILIKE ${qLike} OR h.cust_num ILIKE ${qLike} OR COALESCE(h.cust_nm, '') ILIKE ${qLike})
        `,
      sql`
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
            MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), '')) as cust_nm,
            COUNT(*) as invoice_count,
            COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as revenue,
            COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp,
            MAX(h.inv_date) as last_invoice
          FROM public.nte_invoice_h h
          WHERE 1=1
            AND (COALESCE(${voidedFlag}::text, '') <> '1' OR UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V')
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND NULLIF(TRIM(h.cust_num), '') IS NOT NULL
            AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(h.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            )
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND TRIM(ddim.tenant_id::text) = ANY(${tenantTags}::text[])
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
            AND (${state}::text IS NULL OR COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') = ${state})
            AND (${shipVia}::text IS NULL OR COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown') = ${shipVia})
            AND (${invoice}::text IS NULL OR TRIM(h.invoice_num) = ${invoice})
            AND (${cust}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${cust})
            AND (${period}::text IS NULL OR (
              CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(h.inv_date::date, 'YYYY') ELSE TO_CHAR(h.inv_date::date, 'YYYY-MM') END
            ) = ${period})
            AND (${qLike}::text IS NULL OR h.invoice_num ILIKE ${qLike} OR h.cust_num ILIKE ${qLike} OR COALESCE(h.cust_nm, '') ILIKE ${qLike})
          /* search matches invoice number, customer number, or customer name */
          GROUP BY TRIM(h.tenant_id::text), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')
          ORDER BY revenue DESC NULLS LAST
          LIMIT ${pageSize} OFFSET ${offset}
        `,
    ]);

    return {
      title: metricTitle(metric),
      subtitle: filters.length ? filters.join(" · ") : "All invoices",
      grain,
      dash: "invoice",
      amountLabel: "Merchandise amount",
      gpLabel: "GP $",
      totals: {
        rows: num(totals[0]?.row_count),
        revenue: num(totals[0]?.revenue),
        gp: num(totals[0]?.gp),
      },
      columns: withTenantColumn(scope, [
        { key: "custNum", label: "Customer #" },
        { key: "custNm", label: "Customer" },
        { key: "invoiceCount", label: "Invoices", format: "number" },
        { key: "revenue", label: "Merchandise amount", format: "money" },
        { key: "gp", label: "GP $", format: "money" },
        { key: "lastInvoice", label: "Last Invoice", format: "date" },
      ]),
      rows: rows.map((r: any) =>
        attachDrillTenant(
          scope,
          {
            custNum: r.cust_num,
            custNm: r.cust_nm,
            invoiceCount: num(r.invoice_count),
            revenue: num(r.revenue),
            gp: num(r.gp),
            lastInvoice: r.last_invoice,
          },
          String(r.tenant_tag || "")
        )
      ),
      page,
      pageSize,
      totalRows: num(totals[0]?.row_count),
    };
  }

  if (grain === "lines") {
    const [totals, rows] = await Promise.all([
      sql`
          SELECT
            COUNT(*) as row_count,
            COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as revenue
          FROM public.nte_invoice_d d
          INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          WHERE 1=1
            AND (COALESCE(${voidedFlag}::text, '') <> '1' OR UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V')
          AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(h.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            )
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            AND (${state}::text IS NULL OR COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') = ${state})
            AND (${shipVia}::text IS NULL OR COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown') = ${shipVia})
            AND (${invoice}::text IS NULL OR TRIM(h.invoice_num) = ${invoice})
            AND (${cust}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${cust})
            AND (${product}::text IS NULL OR COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') = ${product})
            AND (${vendor}::text IS NULL OR COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') = ${vendor})
            AND (${period}::text IS NULL OR (
              CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(h.inv_date::date, 'YYYY') ELSE TO_CHAR(h.inv_date::date, 'YYYY-MM') END
            ) = ${period})
            AND (${qLike}::text IS NULL OR h.invoice_num ILIKE ${qLike} OR h.cust_num ILIKE ${qLike} OR COALESCE(h.cust_nm, '') ILIKE ${qLike})
        `,
      sql`
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            d."INVOICE#" as invoice_num,
            h.inv_date,
            d."PROD" as prod,
            d."PROD.DESC" as prod_desc,
            d."ORIG.ORD.QTY" as qty,
            d."LINE.EXT" as line_ext,
            COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), '') as vendor,
            COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), '') as salesman,
            COALESCE(NULLIF(TRIM(h.shipto_state), ''), '') as state
          FROM public.nte_invoice_d d
          INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          WHERE 1=1
            AND (COALESCE(${voidedFlag}::text, '') <> '1' OR UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V')
          AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(h.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            )
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            AND (${state}::text IS NULL OR COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') = ${state})
            AND (${shipVia}::text IS NULL OR COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown') = ${shipVia})
            AND (${invoice}::text IS NULL OR TRIM(h.invoice_num) = ${invoice})
            AND (${cust}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${cust})
            AND (${product}::text IS NULL OR COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') = ${product})
            AND (${vendor}::text IS NULL OR COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') = ${vendor})
            AND (${period}::text IS NULL OR (
              CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(h.inv_date::date, 'YYYY') ELSE TO_CHAR(h.inv_date::date, 'YYYY-MM') END
            ) = ${period})
            AND (${qLike}::text IS NULL OR h.invoice_num ILIKE ${qLike} OR h.cust_num ILIKE ${qLike} OR COALESCE(h.cust_nm, '') ILIKE ${qLike})
          ORDER BY h.inv_date::date DESC NULLS LAST, d."INVOICE#" DESC
          LIMIT ${pageSize} OFFSET ${offset}
        `,
    ]);

    return {
      title: metricTitle(metric),
      subtitle: filters.length ? filters.join(" · ") : "Invoice line items",
      grain,
      dash: "invoice",
      amountLabel: "Line sales",
      gpLabel: "GP $",
      totals: {
        rows: num(totals[0]?.row_count),
        revenue: num(totals[0]?.revenue),
        gp: 0,
      },
      columns: withTenantColumn(scope, [
        { key: "invoiceNum", label: "Invoice #" },
        { key: "invDate", label: "Invoice Date", format: "date" },
        { key: "prod", label: "Product" },
        { key: "prodDesc", label: "Description" },
        { key: "qty", label: "Qty" },
        { key: "lineExt", label: "Line sales", format: "money" },
        { key: "vendor", label: "Vendor" },
        { key: "salesman", label: "Salesman" },
        { key: "state", label: "State" },
      ]),
      rows: rows.map((r: any) =>
        attachDrillTenant(
          scope,
          {
            invoiceNum: r.invoice_num,
            invDate: r.inv_date,
            prod: r.prod,
            prodDesc: r.prod_desc,
            qty: r.qty,
            lineExt: num(String(r.line_ext || "").replace(/[, ]/g, "")),
            vendor: r.vendor,
            salesman: r.salesman,
            state: r.state,
          },
          String(r.tenant_tag || "")
        )
      ),
      page,
      pageSize,
      totalRows: num(totals[0]?.row_count),
    };
  }

  const [totals, rows] = await Promise.all([
    sql`
        SELECT
          COUNT(*) as row_count,
          COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as revenue,
          COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as gp
        FROM public.nte_invoice_h h
        WHERE 1=1
            AND (COALESCE(${voidedFlag}::text, '') <> '1' OR UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V')
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND EXISTS (
            SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
            WHERE TRIM(h.tenant_id::text) = s.tag
              AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
          )
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND TRIM(ddim.tenant_id::text) = ANY(${tenantTags}::text[])
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
          AND (${state}::text IS NULL OR COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') = ${state})
          AND (${shipVia}::text IS NULL OR COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown') = ${shipVia})
          AND (${invoice}::text IS NULL OR TRIM(h.invoice_num) = ${invoice})
          AND (${cust}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${cust})
          AND (${period}::text IS NULL OR (
            CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(h.inv_date::date, 'YYYY') ELSE TO_CHAR(h.inv_date::date, 'YYYY-MM') END
          ) = ${period})
            AND (${qLike}::text IS NULL OR h.invoice_num ILIKE ${qLike} OR h.cust_num ILIKE ${qLike} OR COALESCE(h.cust_nm, '') ILIKE ${qLike})
      `,
    /* invoice grain follows the customer grain */
    sql`
        SELECT
          TRIM(h.tenant_id::text) as tenant_tag,
          h.invoice_num,
          h.inv_date,
          h.cust_num,
          h.cust_nm,
          COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), '') as salesman,
          COALESCE(NULLIF(TRIM(h.shipto_state), ''), '') as state,
          COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), '') as ship_via,
          h.mdse_amt,
          h.inv_amount,
          h.inv_net_gp_dollar,
          h.due_date
        FROM public.nte_invoice_h h
        WHERE 1=1
            AND (COALESCE(${voidedFlag}::text, '') <> '1' OR UPPER(RIGHT(TRIM(COALESCE(h.invoice_num, '')), 1)) = 'V')
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND EXISTS (
            SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
            WHERE TRIM(h.tenant_id::text) = s.tag
              AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
          )
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND TRIM(ddim.tenant_id::text) = ANY(${tenantTags}::text[])
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
          AND (${state}::text IS NULL OR COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') = ${state})
          AND (${shipVia}::text IS NULL OR COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown') = ${shipVia})
          AND (${invoice}::text IS NULL OR TRIM(h.invoice_num) = ${invoice})
          AND (${cust}::text IS NULL OR COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') = ${cust})
          AND (${period}::text IS NULL OR (
            CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(h.inv_date::date, 'YYYY') ELSE TO_CHAR(h.inv_date::date, 'YYYY-MM') END
          ) = ${period})
            AND (${qLike}::text IS NULL OR h.invoice_num ILIKE ${qLike} OR h.cust_num ILIKE ${qLike} OR COALESCE(h.cust_nm, '') ILIKE ${qLike})
        ORDER BY h.inv_date::date DESC NULLS LAST, h.invoice_num DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `,
  ]);

  return {
    title: metricTitle(metric),
    subtitle: filters.length ? filters.join(" · ") : "Invoice headers",
    grain,
    dash: "invoice",
    amountLabel: "Merchandise amount",
    gpLabel: "GP $",
    totals: {
      rows: num(totals[0]?.row_count),
      revenue: num(totals[0]?.revenue),
      gp: num(totals[0]?.gp),
    },
    columns: withTenantColumn(scope, [
      { key: "invoiceNum", label: "Invoice #" },
      { key: "invDate", label: "Invoice Date", format: "date" },
      { key: "custNum", label: "Customer #" },
      { key: "custNm", label: "Customer" },
      { key: "salesman", label: "Salesman" },
      { key: "state", label: "State" },
      { key: "shipVia", label: "Ship Via" },
      { key: "mdseAmt", label: "Merchandise amount", format: "money" },
      { key: "invAmount", label: "Invoice amount", format: "money" },
      { key: "gp", label: "GP $", format: "money" },
      { key: "dueDate", label: "Due Date", format: "date" },
    ]),
    rows: rows.map((r: any) =>
      attachDrillTenant(
        scope,
        {
          invoiceNum: r.invoice_num,
          invDate: r.inv_date,
          custNum: r.cust_num,
          custNm: r.cust_nm,
          salesman: r.salesman,
          state: r.state,
          shipVia: r.ship_via,
          mdseAmt: num(String(r.mdse_amt || "").replace(/[, ]/g, "")),
          invAmount: num(String(r.inv_amount || "").replace(/[, ]/g, "")),
          gp: num(String(r.inv_net_gp_dollar || "").replace(/[, ]/g, "")),
          dueDate: r.due_date,
        },
        String(r.tenant_tag || "")
      )
    ),
    page,
    pageSize,
    totalRows: num(totals[0]?.row_count),
  };
}
