import { dashHref } from "../dashHref";
import {
  product360InventoryHref,
  product360MarginHref,
  product360OrdersHref,
  product360ReturnsHref,
  product360SalesDrillHref,
} from "./productDrillHref";
import { getSql, parseYearMonth } from "../db";
import type { SalesmanScope } from "../auth/salesmanFilter";
import { loadInvoiceDrilldown } from "../loadInvoiceDrilldown";
import { buildGmroi, buildLacking, buildOverview, loadInventoryBundle } from "../inventoryLib";
import { parseInventoryQuery } from "../inventoryQuery";
import { loadReturnsOverview } from "../returnsLib";
import { parseReturnsQuery } from "../returnsQuery";
import { ytdLytdWindow } from "../years";
import {
  num,
  polish360Headline,
  resolve360SalesmanScope,
  scopedRequest,
  sliceOf,
  text,
  type Mikes360Filters,
  type Mikes360LoadMode,
} from "./assemble";
import { listProductsLite } from "./lists";
import { displayFilterLabel, incomingRequestLabels } from "../demo/incomingFilterLabel";
import { resolveDemoSkuFilter } from "../demo/resolveIdentityFilter";
import { sessionDemoEnabled } from "../demo/session";
import { parseProductToken, product360SkuHrefsAllowed, resolveProductCompanyTag } from "../productFilter";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";
import { requireScopeForRequest } from "../tenantScopeRequest";
import type { TenantScope } from "../tenant-scope";
import {
  resolveProduct360TenantQuery,
  selectedProduct360CompanyTag,
} from "./product360Scope";
import {
  buildProduct360Brief,
  defaultProduct360Sources,
  polishProduct360Brief,
  product360Prompt,
  productLetterFromSales,
  type Product360Brief,
  type Product360Snap,
  type Product360Source,
} from "./productBrief";

export type Product360LoadOpts = Mikes360Filters & {
  request: Request;
  companyTag: string | null;
  tenantScope?: TenantScope | null;
  product: string;
  /** Tenant tag from `tag:SKU` when the caller already parsed the token. */
  productTenant?: string;
  skipNarrative?: boolean;
  mode?: Mikes360LoadMode;
  salesmanScope?: SalesmanScope | null;
};

function emptyCall() {
  return { ok: true as const, error: "", data: null };
}

async function polishBrief(request: Request, snap: Product360Snap, brief: Product360Brief) {
  const polished = await polish360Headline(
    request,
    "You are Mike. Rewrite the supplied product headline only. Do not invent metrics.",
    product360Prompt(snap, brief)
  );
  if (!polished.text) return { brief: brief, source: "rules" as const };
  return { brief: polishProduct360Brief(brief, polished.text), source: polished.source };
}

async function loadOpenOrdersForProduct(opts: {
  tenantTags: string[];
  product: string;
  salesman: string | null;
  branch: string | null;
}) {
  const sql = getSql();
  const tenantTags = opts.tenantTags;
  const product = opts.product;
  const salesman = opts.salesman;
  const branch = opts.branch;
  const rows = await sql`
    SELECT
      NULLIF(TRIM(d."ORDER#"), '') as order_num,
      COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
      COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
      COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
      COALESCE(NULLIF(TRIM(h."date"), ''), '') as ord_date,
      COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.OPEN"), ',', ''), ' ', ''), '')::numeric, 0) as qty_open,
      COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) as qty_bo,
      (
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.OPEN"), ',', ''), ' ', ''), '')::numeric, 0)
        * COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."NET.PRICE"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."PRICE"), ',', ''), ' ', ''), '')::numeric,
            0
          )
      ) as open_mdse
    FROM public.nte_so_d d
    INNER JOIN public.nte_so_h h
      ON NULLIF(TRIM(h.order_num), '') = NULLIF(TRIM(d."ORDER#"), '')
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
    WHERE 1=1
      AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
      AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.OPEN"), ',', ''), ' ', ''), '')::numeric, 0) > 0
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    ORDER BY h."date" DESC NULLS LAST, d."ORDER#" DESC
    LIMIT 40
  `;
  const recent: any[] = [];
  let openMdse = 0;
  let qtyOpen = 0;
  let qtyBo = 0;
  const orderSet: Record<string, boolean> = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const orderNum = text(row.order_num);
    const amt = num(row.open_mdse);
    openMdse += amt;
    qtyOpen += num(row.qty_open);
    qtyBo += num(row.qty_bo);
    if (orderNum) orderSet[orderNum] = true;
    if (recent.length < 8) {
      recent.push({
        orderNum: orderNum,
        ordDate: text(row.ord_date).slice(0, 10),
        customer: text(row.customer),
        salesman: text(row.salesman),
        qtyOpen: num(row.qty_open),
        qtyBo: num(row.qty_bo),
        openMdse: amt,
      });
    }
  }
  return {
    kpis: {
      orders: Object.keys(orderSet).length,
      sales: openMdse,
      qtyOpen: qtyOpen,
      qtyBo: qtyBo,
    },
    recent: recent,
  };
}

async function loadTopCustomersForProduct(opts: {
  request: Request;
  tenantTags: string[];
  product: string;
  ytdStart: string;
  ytdEnd: string;
  salesmanScope?: SalesmanScope | null;
}) {
  const sql = getSql();
  const parsed = parseYearMonth(opts.request, undefined, resolve360SalesmanScope(opts.salesmanScope));
  const tenantTags = opts.tenantTags;
  const product = opts.product;
  const salesman = parsed.salesman;
  const branch = parsed.branch;
  const productLine = parsed.productLine;
  const priceGroup = parsed.priceGroup;
  const ytdStart = opts.ytdStart;
  const ytdEnd = opts.ytdEnd;
  const rows = await sql`
    SELECT
      COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
      MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
      COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
      COALESCE(SUM(COALESCE(
        NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
        NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
        0
      )), 0) as gp
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h
      ON h.invoice_num = d."INVOICE#"
      AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
    WHERE 1=1
    AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
      AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
      AND h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
      AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
    GROUP BY 1
    ORDER BY sales DESC NULLS LAST
    LIMIT 8
  `;
  const out: { cust: string; name: string; sales: number; gp: number; gpPct: number | null }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const sales = num(rows[i].sales);
    const gp = num(rows[i].gp);
    out.push({
      cust: text(rows[i].cust),
      name: text(rows[i].name) || text(rows[i].cust),
      sales: sales,
      gp: gp,
      gpPct: sales > 0 ? Math.round((gp / sales) * 1000) / 10 : null,
    });
  }
  return out;
}

async function resolveProduct360Query(
  opts: Product360LoadOpts,
  sku?: { product?: string; productTenant?: string }
) {
  let tenantScope = opts.tenantScope || null;
  if (!tenantScope && !selectedProduct360CompanyTag(opts.companyTag)) {
    try {
      tenantScope = await requireScopeForRequest(opts.request);
    } catch {
      tenantScope = null;
    }
  }
  return resolveProduct360TenantQuery({
    companyTag: opts.companyTag,
    tenantScope: tenantScope,
    product: sku && sku.product != null ? sku.product : opts.product,
    productTenant: sku && sku.productTenant != null ? sku.productTenant : opts.productTenant,
  });
}

export async function loadProduct360(opts: Product360LoadOpts) {
  const parsed = parseYearMonth(opts.request, undefined, resolve360SalesmanScope(opts.salesmanScope));
  const token = parseProductToken(opts.product);
  const productTenant = String(opts.productTenant || token.productTenant || "").trim();
  const rawSku = text(token.product);
  const incomingProduct = incomingRequestLabels(opts.request, ["product", "prod"]);
  const incomingSku = text(parseProductToken(incomingProduct).product);
  const demoMode = await sessionDemoEnabled();
  const product = demoMode ? text(await resolveDemoSkuFilter(rawSku, opts.companyTag)) : rawSku;
  const displayProduct = demoMode ? displayFilterLabel(incomingSku || rawSku, null) : null;
  const sqlCompanyTag = resolveProductCompanyTag(opts.companyTag, productTenant);
  const query = await resolveProduct360Query(opts, { product: product, productTenant: productTenant });
  const tenantTags = query.tenantTags;
  const filters: Mikes360Filters = {
    year: opts.year,
    month: opts.month,
    salesman: opts.salesman,
    branch: opts.branch,
    productLine: opts.productLine || parsed.productLine || "",
    priceGroup: opts.priceGroup || parsed.priceGroup || "",
    tenant: query.mismatch ? "" : text(query.companyTag),
  };
  const sliceFilters: Mikes360Filters = Object.assign({}, filters, {
    tenant: query.mismatch ? sqlCompanyTag || filters.tenant : query.companyTag || filters.tenant,
  });
  const mode: Mikes360LoadMode = opts.mode === "core" || opts.mode === "slices" ? opts.mode : "full";

  if (!product) {
    let products: { product: string; name: string; productLine: string; vendor: string }[] = [];
    let listError = "";
    if (!query.companyTag) {
      listError = PICK_ONE_TENANT;
    } else {
      try {
        products = await listProductsLite(opts.request, query.companyTag, opts.salesmanScope);
      } catch (e: any) {
        listError = e && e.message ? String(e.message) : "Product list failed";
      }
    }
    return {
      products: products,
      selectedProduct: "",
      identity: null,
      sales: null,
      inventory: null,
      invoices: null,
      orders: null,
      returns: null,
      customers: null,
      margin: null,
      hrefs: {},
      sources: [],
      mikeBrief: null,
      mikeSource: "rules",
      errors: listError ? [listError] : [],
      error: listError || undefined,
    };
  }

  const ytd = ytdLytdWindow(parsed.year, parsed.month);
  const ytdStart = ytd.ytdStart;
  const ytdEnd = ytd.ytdEnd;
  const lytdStart = ytd.lytdStart;
  const lytdEnd = ytd.lytdEnd;
  const vsLabel = ytd.vsLabel || "LYTD";
  const salesman = parsed.salesman;
  const branch = parsed.branch;
  const productLine = parsed.productLine;
  const priceGroup = parsed.priceGroup;
  const startDate = parsed.startDate;
  const endDate = parsed.endDate;
  const sql = getSql();

  const coreCall = async function () {
    const [totals, monthly] = await Promise.all([
      sql`
        SELECT
          MAX(COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), NULLIF(TRIM(d."PROD"), ''), ${product})) as description,
          MAX(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) as product_line,
          MAX(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) as price_group,
          MAX(COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown')) as vendor,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as ytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as lytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          ) ELSE 0 END), 0) as gp,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          ) ELSE 0 END), 0) as gp_ly,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."ORIG.ORD.QTY"), ',', ''), ' ', ''), '')::numeric,
            0
          ) ELSE 0 END), 0) as units,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN NULLIF(TRIM(d."INVOICE#"), '') END) as invoices,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END) as customers
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h
          ON h.invoice_num = d."INVOICE#"
          AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
          AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
          AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
      `,
      sql`
        SELECT
          TO_CHAR(h.inv_date::date, 'YYYY-MM') as month,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as revenue,
          COALESCE(SUM(COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          )), 0) as gp
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h
          ON h.invoice_num = d."INVOICE#"
          AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
          AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
          AND h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        GROUP BY 1
        ORDER BY 1
      `,
    ]);
    return { totals: totals[0] || {}, monthly: monthly };
  };

  const invoiceReq = scopedRequest(opts.request, "/api/drilldown", sliceFilters, {
    dash: "invoice",
    metric: "lines",
    product: product,
    pageSize: "8",
  });

  const sliceCalls = async function () {
    const invReq = scopedRequest(opts.request, "/api/inventory/overview", sliceFilters, { prod: product });
    return Promise.all([
      loadInvoiceDrilldown(invoiceReq, {
        salesmanScope: resolve360SalesmanScope(opts.salesmanScope),
        skuAlreadyDecoded: true,
      }).catch(function (e: any) {
        return { error: e && e.message ? String(e.message) : "Invoice drilldown failed" };
      }),
      (async function () {
        if (!query.companyTag) {
          return { ok: false, error: PICK_ONE_TENANT };
        }
        try {
          const q = Object.assign({}, parseInventoryQuery(invReq), { companyTag: query.companyTag });
          const bundle = await loadInventoryBundle(query.companyTag);
          return {
            ok: true,
            error: "",
            overview: buildOverview(bundle, q),
            gmroi: buildGmroi(bundle, q, { limit: 8 }),
            lacking: buildLacking(bundle, q, { limit: 8 }),
          };
        } catch (e: any) {
          return { ok: false, error: e && e.message ? String(e.message) : "Inventory failed" };
        }
      })(),
      (async function () {
        if (!query.companyTag) {
          return { ok: false, error: PICK_ONE_TENANT, data: null };
        }
        try {
          const q = Object.assign(
            {},
            parseReturnsQuery(scopedRequest(opts.request, "/api/returns/overview", sliceFilters, { product: product })),
            { companyTag: query.companyTag }
          );
          return { ok: true, error: "", data: await loadReturnsOverview(q) };
        } catch (e: any) {
          return { ok: false, error: e && e.message ? String(e.message) : "Returns failed", data: null };
        }
      })(),
      loadOpenOrdersForProduct({
        tenantTags: tenantTags,
        product: product,
        salesman: parsed.salesman,
        branch: parsed.branch,
      }).then(
        function (data) {
          return { ok: true, error: "", data: data };
        },
        function (e: any) {
          return { ok: false, error: e && e.message ? String(e.message) : "Open orders failed", data: null };
        }
      ),
      loadTopCustomersForProduct({
        request: opts.request,
        tenantTags: tenantTags,
        product: product,
        ytdStart: ytdStart,
        ytdEnd: ytdEnd,
        salesmanScope: opts.salesmanScope,
      }).then(
        function (rows) {
          return { ok: true, error: "", data: rows };
        },
        function (e: any) {
          return { ok: false, error: e && e.message ? String(e.message) : "Top customers failed", data: null };
        }
      ),
    ]);
  };

  const emptyCore = { totals: {} as any, monthly: [] as any[] };
  let core: { totals: any; monthly: any[] } = emptyCore;
  let coreError = "";
  let invoices: any = { rows: [], totals: { rows: 0, revenue: 0, gp: 0 } };
  let inventory: any = { ok: true, error: "", overview: null, gmroi: null, lacking: null };
  let returns: any = { ok: true, error: "", data: null };
  let orders: any = emptyCall();
  let topCustomers: any = emptyCall();

  if (mode === "core") {
    try {
      core = await coreCall();
    } catch (e: any) {
      core = emptyCore;
      coreError = e && e.message ? String(e.message) : "Product core failed";
    }
  } else if (mode === "slices") {
    [invoices, inventory, returns, orders, topCustomers] = await sliceCalls();
  } else {
    const loaded = await Promise.all([
      coreCall().catch(function (e: any) {
        coreError = e && e.message ? String(e.message) : "Product core failed";
        return emptyCore;
      }),
      sliceCalls(),
    ] as const);
    core = loaded[0];
    [invoices, inventory, returns, orders, topCustomers] = loaded[1];
  }

  const t = core.totals || {};
  const ytdSales = num(t.ytd);
  const lytdSales = num(t.lytd);
  const gp = num(t.gp);
  const gpLy = num(t.gp_ly);
  const growthPct =
    lytdSales > 0 ? Math.round(((ytdSales - lytdSales) / lytdSales) * 1000) / 10 : ytdSales > 0 ? null : null;
  const gpPct = ytdSales > 0 ? Math.round((gp / ytdSales) * 1000) / 10 : null;
  const name = text(t.description) || product;
  const line = text(t.product_line) || "Unknown";
  const group = text(t.price_group) || "Unknown";
  const vendor = text(t.vendor) || "Unknown";
  const letter = productLetterFromSales(growthPct, gpPct, ytdSales);

  const hrefSku = displayProduct || product;
  const hrefs = !query.mismatch && product360SkuHrefsAllowed(opts.companyTag, productTenant)
    ? {
        invoices: product360SalesDrillHref(filters, hrefSku, ytdStart, ytdEnd),
        lytdInvoices: product360SalesDrillHref(filters, hrefSku, lytdStart, lytdEnd),
        topProducts: dashHref("/invoice-dash/top-products", filters, { from: ytdStart, to: ytdEnd }),
        margin: product360MarginHref(filters, hrefSku, ytdStart, ytdEnd),
        inventory: product360InventoryHref(filters, hrefSku, "/inventory-dash/overview"),
        gmroi: product360InventoryHref(filters, hrefSku, "/inventory-dash/gmroi"),
        shorts: product360InventoryHref(filters, hrefSku, "/inventory-dash/shorts"),
        returns: product360ReturnsHref(filters, hrefSku),
        orders: product360OrdersHref(filters, hrefSku),
        vendor: vendor && vendor !== "Unknown" ? dashHref("/mikes-360/vendor", filters, { vendor: vendor }) : "",
      }
    : {
        invoices: "",
        lytdInvoices: "",
        topProducts: "",
        margin: "",
        inventory: "",
        gmroi: "",
        shorts: "",
        returns: "",
        orders: "",
        vendor: "",
      };

  const overviewKpis = (inventory && inventory.overview && inventory.overview.kpis) || {};
  const gmroiKpis = (inventory && inventory.gmroi && inventory.gmroi.kpis) || {};
  const lackingKpis = (inventory && inventory.lacking && inventory.lacking.kpis) || {};
  const returnKpis = (returns && returns.data && returns.data.kpis) || {};
  const orderKpis = (orders && orders.data && orders.data.kpis) || {};

  const snap: Product360Snap = {
    name: displayProduct || name,
    product: displayProduct || product,
    productLine: line,
    priceGroup: group,
    vendor: vendor,
    letter: letter.letter,
    ytd: ytdSales,
    lytd: lytdSales,
    growthPct: growthPct,
    gp: gp,
    gpLy: gpLy,
    gpPct: gpPct,
    invoices: num(t.invoices),
    units: num(t.units),
    customers: num(t.customers),
    inventoryValue: num(overviewKpis.totalValue),
    onHand:
      overviewKpis.totalOnHand != null && overviewKpis.totalOnHand !== ""
        ? num(overviewKpis.totalOnHand)
        : null,
    gmroi: gmroiKpis.gmroi != null && Number.isFinite(Number(gmroiKpis.gmroi)) ? Number(gmroiKpis.gmroi) : null,
    turns: gmroiKpis.turns != null && Number.isFinite(Number(gmroiKpis.turns)) ? Number(gmroiKpis.turns) : null,
    shortValue: num(lackingKpis.shortValue),
    shortQty: num(lackingKpis.shortQty),
    returnSales: num(returnKpis.returnSales),
    returnPct:
      returnKpis.pctOfSales != null && Number.isFinite(Number(returnKpis.pctOfSales))
        ? Number(returnKpis.pctOfSales) * 100
        : null,
    openOrderSales: num(orderKpis.sales),
    openOrders: num(orderKpis.orders),
    hrefs: hrefs,
  };

  const rulesBrief = buildProduct360Brief(snap);
  const mike =
    mode === "slices" || opts.skipNarrative
      ? { brief: rulesBrief, source: "skipped" as const }
      : await polishBrief(opts.request, snap, rulesBrief);
  const sources: Product360Source[] = defaultProduct360Sources(hrefs);

  const invoiceRows = !invoices.error && Array.isArray(invoices.rows) ? invoices.rows : [];
  const gmroiList =
    inventory && inventory.gmroi && Array.isArray(inventory.gmroi.topGmroi) ? inventory.gmroi.topGmroi : [];
  const gmroiRow = gmroiList[0] || null;
  const warehouseRows =
    inventory && inventory.overview && Array.isArray(inventory.overview.valueByWarehouse)
      ? inventory.overview.valueByWarehouse
      : [];
  const shortRows = inventory && inventory.lacking && Array.isArray(inventory.lacking.worst) ? inventory.lacking.worst : [];

  const errors: string[] = [];
  if (coreError) errors.push(coreError);
  if (invoices.error) errors.push(String(invoices.error));
  if (inventory && !inventory.ok && inventory.error) errors.push(String(inventory.error));
  if (returns && !returns.ok && returns.error) errors.push(String(returns.error));
  if (orders && !orders.ok && orders.error) errors.push(String(orders.error));

  const payload: any = {
    products: [],
    selectedProduct: displayProduct || product,
    identity: {
      product: displayProduct || product,
      name: displayProduct || name,
      productLine: line,
      priceGroup: group,
      vendor: vendor,
      letter: letter.letter,
      letterLabel: letter.label,
    },
    sales: {
      ytd: ytdSales,
      lytd: lytdSales,
      growthPct: growthPct,
      gp: gp,
      gpLy: gpLy,
      gpPct: gpPct,
      units: num(t.units),
      invoices: num(t.invoices),
      customers: num(t.customers),
      vsLabel: vsLabel,
      monthly: Array.isArray(core.monthly)
        ? core.monthly.map(function (row: any) {
            return { month: text(row.month), revenue: num(row.revenue), gp: num(row.gp) };
          })
        : [],
    },
    inventory: sliceOf(
      inventory && inventory.ok
        ? {
            asOf: inventory.overview && inventory.overview.asOf,
            kpis: {
              totalValue: num(overviewKpis.totalValue),
              totalOnHand: num(overviewKpis.totalOnHand),
              gmroi: gmroiKpis.gmroi,
              gmroiInfinite: gmroiKpis.gmroiInfinite,
              turns: gmroiKpis.turns,
              turnsInfinite: gmroiKpis.turnsInfinite,
              shortValue: num(lackingKpis.shortValue),
              shortQty: num(lackingKpis.shortQty),
              atRisk: num(lackingKpis.atRiskSkus),
            },
            gmroi: gmroiRow,
            warehouses: warehouseRows,
            shorts: shortRows.slice(0, 4),
          }
        : null,
      inventory && inventory.error ? String(inventory.error) : ""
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
    orders: sliceOf(orders && orders.ok ? orders.data : null, orders && orders.error ? String(orders.error) : ""),
    returns: sliceOf(
      returns && returns.ok ? { kpis: returnKpis } : null,
      returns && returns.ok ? "" : String((returns && returns.error) || "")
    ),
    customers: sliceOf(
      topCustomers && topCustomers.ok ? { rows: topCustomers.data || [] } : null,
      topCustomers && topCustomers.error ? String(topCustomers.error) : ""
    ),
    margin: sliceOf(
      {
        marginYtd: gp,
        marginLytd: gpLy,
        marginPctYtd: gpPct,
      },
      ""
    ),
    hrefs: hrefs,
    sources: sources,
    mikeBrief: mike.brief,
    mikeSource: mike.source,
    errors: errors,
    error: coreError || undefined,
  };

  if (mode === "slices") {
    return {
      selectedProduct: payload.selectedProduct,
      inventory: payload.inventory,
      invoices: payload.invoices,
      orders: payload.orders,
      returns: payload.returns,
      customers: payload.customers,
      errors: payload.errors,
      partial: "slices",
    };
  }
  if (mode === "core") {
    return {
      products: payload.products,
      selectedProduct: payload.selectedProduct,
      identity: payload.identity,
      sales: payload.sales,
      margin: payload.margin,
      hrefs: payload.hrefs,
      sources: payload.sources,
      mikeBrief: payload.mikeBrief,
      mikeSource: payload.mikeSource,
      errors: payload.errors,
      error: payload.error,
      partial: "core",
    };
  }
  return payload;
}
