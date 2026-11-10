// @ts-nocheck
import { GET as getTopProducts } from "../../api/top-products/route";
import { GET as getInvoiceMargin } from "../../api/invoice/margin/route";
import { GET as getInventoryOverview } from "../../api/inventory/overview/route";
import { GET as getInventoryGmroi } from "../../api/inventory/gmroi/route";
import { GET as getInventoryLacking } from "../../api/inventory/lacking/route";
import { dashHref } from "../dashHref";
import { getSql, parseYearMonth } from "../db";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { loadInvoiceDrilldown } from "../loadInvoiceDrilldown";
import { loadReturnsOverview } from "../returnsLib";
import { parseReturnsQuery } from "../returnsQuery";
import { ytdLytdWindow } from "../years";
import {
  callGet,
  num,
  polish360Headline,
  resolve360SalesmanScope,
  scopedRequest,
  sliceOf,
  text,
  type Mikes360Filters,
  type Mikes360LoadMode,
} from "./assemble";
import { listProductLinesLite } from "./lists";
import { displayFilterLabel, incomingRequestLabels } from "../demo/incomingFilterLabel";
import { sessionDemoEnabled } from "../demo/session";
import { resolveScopedTenantTags, scopeTagOpts } from "../tenantScopeQuery";
import {
  buildProductLine360Brief,
  defaultProductLine360Sources,
  polishProductLine360Brief,
  productLine360Prompt,
  productLineLetterGrade,
  type ProductLine360Brief,
  type ProductLine360Snap,
  type ProductLine360Source,
} from "./productLineBrief";

export type ProductLine360LoadOpts = Mikes360Filters & {
  request: Request;
  companyTag: string | null;
  productLine: string;
  priceGroup?: string;
  skipNarrative?: boolean;
  mode?: Mikes360LoadMode;
  salesmanScope?: SalesmanScope | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
};

function singleLine(value: string) {
  const raw = text(value);
  if (!raw || raw === "all" || raw.indexOf(",") >= 0) return "";
  return raw;
}

function dimExtra(line: string, priceGroup?: string) {
  return {
    productLine: line,
    priceGroup: priceGroup && priceGroup !== "all" ? priceGroup : undefined,
  };
}

/** Line EXT in the calendar YTD window, same grain as the product-line YTD KPI. */
async function loadLineYtdCustomers(
  request: Request,
  filters: Mikes360Filters,
  companyTag: string | null,
  line: string,
  priceGroup: string | undefined,
  salesmanScope?: SalesmanScope | null,
  tenantScope?: { tenantTags?: string[] | null } | null
) {
  const tenantTags = resolveScopedTenantTags({ companyTag: companyTag, tenantScope: tenantScope });
  const extra = dimExtra(line, priceGroup);
  const scoped = scopedRequest(request, "/api/mikes-360/product-line", filters, extra);
  const sql = getSql();
  const parsed = parseYearMonth(scoped, undefined, resolve360SalesmanScope(salesmanScope));
  const ytd = ytdLytdWindow(parsed.year, parsed.month);
  const salesman = parsed.salesman;
  const branch = parsed.branch;
  const productLine = parsed.productLine;
  const priceGroupCsv = parsed.priceGroup;
  const ytdStart = ytd.ytdStart;
  const ytdEnd = ytd.ytdEnd;
  const lytdStart = ytd.lytdStart;
  const lytdEnd = ytd.lytdEnd;
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
      MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) as lytd,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp
    FROM (
      SELECT
        d."INVOICE#" as invoice_num,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
        COALESCE(
          NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
          NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
          0
        ) as gp
      FROM public.nte_invoice_d d
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
        AND (${priceGroupCsv}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroupCsv}::text, ',')) AS x))
    ) line
    INNER JOIN public.nte_invoice_h h
      ON h.invoice_num = line.invoice_num
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
    WHERE h.inv_date IS NOT NULL
      AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    GROUP BY 1
    HAVING COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) <> 0
    ORDER BY sales DESC NULLS LAST
    LIMIT 8
  `;
  const customers: { cust: string; name: string; sales: number; gp: number; gpPct: number | null; growthPct: number | null }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const sales = num(rows[i].sales);
    const lytd = num(rows[i].lytd);
    const gp = num(rows[i].gp);
    customers.push({
      cust: text(rows[i].cust),
      name: text(rows[i].name) || text(rows[i].cust),
      sales: sales,
      gp: gp,
      gpPct: sales > 0 ? Math.round((gp / sales) * 1000) / 10 : null,
      growthPct: lytd > 0 ? Math.round(((sales - lytd) / lytd) * 1000) / 10 : null,
    });
  }
  return customers;
}

async function polishBrief(request: Request, snap: ProductLine360Snap, brief: ProductLine360Brief) {
  const polished = await polish360Headline(
    request,
    "You are Mike. Rewrite the supplied product-line headline only. Do not invent metrics.",
    productLine360Prompt(snap, brief)
  );
  if (!polished.text) return { brief: brief, source: "rules" as const };
  return { brief: polishProductLine360Brief(brief, polished.text), source: polished.source };
}

async function loadLineCore(
  request: Request,
  filters: Mikes360Filters,
  companyTag: string | null,
  line: string,
  priceGroup?: string,
  salesmanScope?: SalesmanScope | null,
  tenantScope?: { tenantTags?: string[] | null } | null
) {
  const tenantTags = resolveScopedTenantTags({ companyTag: companyTag, tenantScope: tenantScope });
  const extra = dimExtra(line, priceGroup);
  const scoped = scopedRequest(request, "/api/mikes-360/product-line", filters, extra);
  const sql = getSql();
  const parsed = parseYearMonth(scoped, undefined, resolve360SalesmanScope(salesmanScope));
  const ytd = ytdLytdWindow(parsed.year, parsed.month);
  const salesman = parsed.salesman;
  const branch = parsed.branch;
  const productLine = parsed.productLine;
  const priceGroupCsv = parsed.priceGroup;
  const ytdStart = ytd.ytdStart;
  const ytdEnd = ytd.ytdEnd;
  const lytdStart = ytd.lytdStart;
  const lytdEnd = ytd.lytdEnd;
  const startDate = parsed.startDate;
  const endDate = parsed.endDate;

  const [totals, monthly] = await Promise.all([
    sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales_ytd,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales_lytd,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ytd,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_lytd,
        COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN h.invoice_num END) as invoices,
        COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.product END) as skus,
        COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END) as customers
      FROM (
        SELECT
          d."INVOICE#" as invoice_num,
          COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
          COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          ) as gp
        FROM public.nte_invoice_d d
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroupCsv}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroupCsv}::text, ',')) AS x))
      ) line
      INNER JOIN public.nte_invoice_h h
        ON h.invoice_num = line.invoice_num
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE h.inv_date IS NOT NULL
        AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as month,
        COALESCE(SUM(line.sales), 0) as revenue,
        COALESCE(SUM(line.gp), 0) as gp,
        COUNT(DISTINCT h.invoice_num) as invoices
      FROM (
        SELECT
          d."INVOICE#" as invoice_num,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
          COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          ) as gp
        FROM public.nte_invoice_d d
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroupCsv}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroupCsv}::text, ',')) AS x))
      ) line
      INNER JOIN public.nte_invoice_h h
        ON h.invoice_num = line.invoice_num
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY month ASC
    `,
  ]);

  const row = totals[0] || {};
  const salesYtd = num(row.sales_ytd);
  const salesLytd = num(row.sales_lytd);
  const gpYtd = num(row.gp_ytd);
  const gpLytd = num(row.gp_lytd);
  const growthPct =
    salesLytd > 0 ? Math.round(((salesYtd - salesLytd) / salesLytd) * 1000) / 10 : null;
  return {
    vsLabel: ytd.vsLabel,
    ytd: salesYtd,
    lytd: salesLytd,
    gp: gpYtd,
    gpLy: gpLytd,
    gpPct: salesYtd > 0 ? Math.round((gpYtd / salesYtd) * 1000) / 10 : null,
    growthPct: growthPct,
    invoices: num(row.invoices),
    skus: num(row.skus),
    customers: num(row.customers),
    monthly: Array.isArray(monthly)
      ? monthly.map(function (m: any) {
          return { month: text(m.month), revenue: num(m.revenue), gp: num(m.gp), invoices: num(m.invoices) };
        })
      : [],
  };
}

export async function loadProductLine360(opts: ProductLine360LoadOpts) {
  resolveScopedTenantTags(scopeTagOpts(opts));
  const selected = singleLine(opts.productLine);
  const incomingLine = incomingRequestLabels(opts.request, ["productLine", "line"]);
  const demoMode = await sessionDemoEnabled();
  const displayLine = demoMode ? displayFilterLabel(incomingLine, selected) : null;
  const mode: Mikes360LoadMode = opts.mode === "core" || opts.mode === "slices" ? opts.mode : "full";
  const filters: Mikes360Filters = {
    year: opts.year,
    month: opts.month,
    salesman: opts.salesman,
    branch: opts.branch,
    tenant: text(opts.companyTag),
  };
  const extra = dimExtra(selected, opts.priceGroup);

  if (!selected) {
    let productLines: { id: string; name: string }[] = [];
    let listError = "";
    try {
      productLines = await listProductLinesLite(opts.request, opts.companyTag, opts.salesmanScope, opts.tenantScope);
    } catch (e: any) {
      listError = e && e.message ? String(e.message) : "Product line list failed";
    }
    return {
      productLines: productLines,
      selectedProductLine: "",
      identity: null,
      sales: null,
      products: null,
      customers: null,
      margin: null,
      inventory: null,
      gmroi: null,
      shorts: null,
      invoices: null,
      returns: null,
      hrefs: {},
      sources: [],
      mikeBrief: null,
      mikeSource: "rules",
      errors: listError ? [listError] : [],
      error: listError || undefined,
    };
  }

  const invoiceReq = scopedRequest(opts.request, "/api/drilldown", filters, {
    dash: "invoice",
    metric: "lines",
    pageSize: "8",
    productLine: selected,
    priceGroup: extra.priceGroup,
  });

  const emptyCall = { ok: true as const, error: "", data: null };
  const emptyDrill = { rows: [], totals: { rows: 0, revenue: 0, gp: 0 } };
  const emptyReturns = { ok: true, error: "", data: null };
  const emptyCore = {
    vsLabel: "LYTD",
    ytd: 0,
    lytd: 0,
    gp: 0,
    gpLy: 0,
    gpPct: null as number | null,
    growthPct: null as number | null,
    invoices: 0,
    skus: 0,
    customers: 0,
    monthly: [] as { month: string; revenue: number; gp: number; invoices: number }[],
  };

  const coreCall = function () {
    return loadLineCore(opts.request, filters, opts.companyTag, selected, opts.priceGroup, opts.salesmanScope, opts.tenantScope);
  };
  const sliceCalls = function () {
    return Promise.all([
      callGet(getTopProducts, opts.request, "/api/top-products", filters, Object.assign({ limit: "12" }, extra)),
      loadLineYtdCustomers(opts.request, filters, opts.companyTag, selected, opts.priceGroup, opts.salesmanScope, opts.tenantScope)
        .then(function (customers) {
          return { ok: true as const, error: "", data: { vsLabel: "YTD", customers: customers } };
        })
        .catch(function (e: any) {
          return {
            ok: false as const,
            error: e && e.message ? String(e.message) : "YTD customers failed",
            data: null,
          };
        }),
      callGet(getInvoiceMargin, opts.request, "/api/invoice/margin", filters, extra),
      callGet(getInventoryOverview, opts.request, "/api/inventory/overview", filters, extra),
      callGet(getInventoryGmroi, opts.request, "/api/inventory/gmroi", filters, extra),
      callGet(getInventoryLacking, opts.request, "/api/inventory/lacking", filters, extra),
      loadInvoiceDrilldown(invoiceReq, { salesmanScope: resolve360SalesmanScope(opts.salesmanScope) }).catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Invoice drilldown failed" };
      }),
      (async function () {
        try {
          const q = Object.assign(
            {},
            parseReturnsQuery(scopedRequest(opts.request, "/api/returns/overview", filters, extra)),
            { companyTag: opts.companyTag, tenantScope: opts.tenantScope }
          );
          return { ok: true, data: await loadReturnsOverview(q) };
        } catch (e: any) {
          return { ok: false, error: e && e.message ? String(e.message) : "Returns failed", data: null };
        }
      })(),
    ]);
  };

  let core = emptyCore;
  let coreError = "";
  let topProducts = emptyCall;
  let topCustomers = emptyCall;
  let margin = emptyCall;
  let inventory = emptyCall;
  let gmroi = emptyCall;
  let shorts = emptyCall;
  let invoices: any = emptyDrill;
  let returns: any = emptyReturns;
  if (mode === "core") {
    try {
      core = await coreCall();
    } catch (e: any) {
      core = emptyCore;
      coreError = e && e.message ? String(e.message) : "Product line core failed";
    }
  } else if (mode === "slices") {
    [topProducts, topCustomers, margin, inventory, gmroi, shorts, invoices, returns] = await sliceCalls();
  } else {
    const loaded = await Promise.all([
      coreCall().catch(function (e: any) {
        coreError = e && e.message ? String(e.message) : "Product line core failed";
        return emptyCore;
      }),
      sliceCalls(),
    ]);
    core = loaded[0];
    [topProducts, topCustomers, margin, inventory, gmroi, shorts, invoices, returns] = loaded[1];
  }

  const productRows = Array.isArray(topProducts.data && topProducts.data.products) ? topProducts.data.products : [];
  const customerRows = Array.isArray(topCustomers.data && topCustomers.data.customers)
    ? topCustomers.data.customers
    : [];
  const attention = Array.isArray(margin.data && margin.data.needsAttention) ? margin.data.needsAttention : [];
  const invoiceRows = !invoices.error && Array.isArray(invoices.rows) ? invoices.rows : [];
  const invKpis = (inventory.data && inventory.data.kpis) || {};
  const gmroiKpis = (gmroi.data && gmroi.data.kpis) || {};
  const shortKpis = (shorts.data && shorts.data.kpis) || {};
  const returnKpis = (returns.data && returns.data.kpis) || {};

  const topSku = productRows[0] || null;
  const topCust = customerRows[0] || null;
  const topCustomerSales = num(topCust && topCust.sales);
  const topCustomerShare =
    core.ytd > 0 && topCustomerSales > 0 ? Math.round((topCustomerSales / core.ytd) * 1000) / 10 : null;

  let marginDropName = "";
  let marginDrop = 0;
  for (let i = 0; i < attention.length; i++) {
    if (num(attention[i].drop) < marginDrop) {
      marginDrop = num(attention[i].drop);
      marginDropName = text(attention[i].name) || text(attention[i].key);
    }
  }

  const letterInfo = productLineLetterGrade(core.growthPct, core.gpPct);
  const hrefFilters = {
    year: filters.year,
    month: filters.month,
    salesman: filters.salesman,
    branch: filters.branch,
    productLine: selected,
    priceGroup: extra.priceGroup,
    tenant: filters.tenant,
  };
  const hrefs = {
    invoices: dashHref("/invoice-dash/overview", hrefFilters),
    invoiceDetail: dashHref("/invoice-dash/drilldown", hrefFilters, { metric: "lines" }),
    topProducts: dashHref("/invoice-dash/top-products", hrefFilters),
    margin: dashHref("/invoice-dash/margin", hrefFilters),
    inventory: dashHref("/inventory-dash/overview", hrefFilters),
    gmroi: dashHref("/inventory-dash/gmroi", hrefFilters),
    shorts: dashHref("/inventory-dash/shorts", hrefFilters),
    returns: dashHref("/returns-dash/products", hrefFilters),
  };

  const snap: ProductLine360Snap = {
    name: displayLine || selected,
    score: letterInfo.score,
    letter: letterInfo.letter,
    gradeLabel: letterInfo.label,
    ytd: core.ytd,
    lytd: core.lytd,
    growthPct: core.growthPct,
    gp: core.gp,
    gpLy: core.gpLy,
    gpPct: core.gpPct,
    invoices: core.invoices,
    skus: core.skus,
    customers: core.customers,
    inventoryValue: num(invKpis.totalValue),
    gmroi: gmroiKpis.gmroi != null ? num(gmroiKpis.gmroi) : invKpis.gmroi != null ? num(invKpis.gmroi) : null,
    turns: gmroiKpis.turns != null ? num(gmroiKpis.turns) : invKpis.turns != null ? num(invKpis.turns) : null,
    shortValue: num(shortKpis.shortValue),
    atRiskSkus: num(shortKpis.atRiskSkus),
    returnSales: num(returnKpis.returnSales),
    topSkuName: text(topSku && (topSku.product || topSku.description)),
    topSkuSales: num(topSku && topSku.sales),
    topCustomerName: text(topCust && (topCust.name || topCust.cust)),
    topCustomerShare: topCustomerShare,
    marginDropName: marginDropName,
    marginDrop: marginDrop,
    hrefs: hrefs,
  };

  const rulesBrief = buildProductLine360Brief(snap);
  const mike =
    mode === "slices" || opts.skipNarrative
      ? { brief: rulesBrief, source: "skipped" as const }
      : await polishBrief(opts.request, snap, rulesBrief);
  const sources: ProductLine360Source[] = defaultProductLine360Sources(hrefs);

  const errors: string[] = [];
  if (coreError) errors.push(coreError);
  if (!topProducts.ok && topProducts.error) errors.push(topProducts.error);
  if (!margin.ok && margin.error) errors.push(margin.error);
  if (!inventory.ok && inventory.error) errors.push(inventory.error);
  if (invoices.error) errors.push(String(invoices.error));

  const payload: any = {
    productLines: [{ id: displayLine || selected, name: displayLine || selected }],
    selectedProductLine: displayLine || selected,
    identity: {
      name: displayLine || selected,
      letter: letterInfo.letter,
      letterLabel: letterInfo.label,
      score: letterInfo.score,
      skus: core.skus,
      customers: core.customers,
    },
    sales: {
      ytd: core.ytd,
      lytd: core.lytd,
      growthPct: core.growthPct,
      gp: core.gp,
      gpLy: core.gpLy,
      gpPct: core.gpPct,
      invoices: core.invoices,
      skus: core.skus,
      customers: core.customers,
      vsLabel: core.vsLabel || "LYTD",
      monthly: core.monthly,
    },
    products: sliceOf(topProducts.ok ? { rows: productRows.slice(0, 8) } : null, topProducts.error),
    customers: sliceOf(
      topCustomers.ok ? { vsLabel: text(topCustomers.data && topCustomers.data.vsLabel), rows: customerRows.slice(0, 8) } : null,
      topCustomers.error
    ),
    margin: sliceOf(
      margin.ok
        ? {
            marginYtd: num(margin.data && margin.data.marginYtd),
            marginPctYtd: num(margin.data && margin.data.marginPctYtd),
            topProducts: Array.isArray(margin.data && margin.data.topProducts) ? margin.data.topProducts.slice(0, 6) : [],
            needsAttention: attention.slice(0, 8),
          }
        : null,
      margin.error
    ),
    inventory: sliceOf(
      inventory.ok
        ? {
            asOf: text(inventory.data && inventory.data.asOf),
            kpis: invKpis,
            topValue: Array.isArray(inventory.data && inventory.data.topValue) ? inventory.data.topValue.slice(0, 8) : [],
          }
        : null,
      inventory.error
    ),
    gmroi: sliceOf(
      gmroi.ok
        ? {
            kpis: gmroiKpis,
            lowGmroi: Array.isArray(gmroi.data && gmroi.data.lowGmroi) ? gmroi.data.lowGmroi.slice(0, 8) : [],
          }
        : null,
      gmroi.error
    ),
    shorts: sliceOf(
      shorts.ok
        ? {
            kpis: shortKpis,
            worst: Array.isArray(shorts.data && shorts.data.worst) ? shorts.data.worst.slice(0, 8) : [],
          }
        : null,
      shorts.error
    ),
    invoices: sliceOf(
      invoices.error
        ? null
        : {
            totals: invoices.totals || { rows: invoiceRows.length, revenue: 0, gp: 0 },
            recent: invoiceRows.slice(0, 8),
          },
      invoices.error ? String(invoices.error) : ""
    ),
    returns: sliceOf(
      returns.ok
        ? {
            kpis: returnKpis,
            topProducts: Array.isArray(returns.data && returns.data.topProducts) ? returns.data.topProducts.slice(0, 6) : [],
          }
        : null,
      returns.ok ? "" : String(returns.error || "")
    ),
    hrefs: hrefs,
    sources: sources,
    mikeBrief: mike.brief,
    mikeSource: mike.source,
    errors: errors,
    error: coreError || undefined,
    gaps: {
      noScorecard:
        "There is no product-line scorecard. The letter grade is a YoY sales + GP% mix, not a peer rank.",
      inventoryLine:
        "Inventory line labels come from invoice history, not the inventory extract, so stock slices can miss SKUs that never billed in the window.",
      topCustomers: "Top customers are this product line's YTD line sales, the same window and grain as the YTD header.",
      ordersQuotes: "Open orders and quotes are header-level and are omitted here — they do not reliably carry product line.",
    },
  };

  if (mode === "slices") {
    return {
      selectedProductLine: payload.selectedProductLine,
      products: payload.products,
      customers: payload.customers,
      margin: payload.margin,
      inventory: payload.inventory,
      gmroi: payload.gmroi,
      shorts: payload.shorts,
      invoices: payload.invoices,
      returns: payload.returns,
      errors: payload.errors,
      gaps: payload.gaps,
      partial: "slices",
    };
  }
  if (mode === "core") payload.partial = "core";
  return payload;
}
