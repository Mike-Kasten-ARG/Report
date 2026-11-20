import { isBackorderLineMode, isNotOnPoMode } from "./backorderReport";
import { getSql } from "./db";
import { DRILLDOWN_METRICS, EXPORT_ROW_MAX, emptyToNull } from "./drilldown";
import { num, parseOpenOrderQuery, parseQuoteQuery } from "./openOrderQuery";
import { taggedFilterCaption } from "./tenantQualifiedFilter";
import { displayFilterLabel } from "./demo/incomingFilterLabel";
import { DEMO_UNKNOWN_CUSTOMER, isDemoCustomerFilterAlias } from "./demo/customerFilterAlias";
import { resolveDemoOpenOrderQuery } from "./demo/resolveIdentityFilter";
import { salesmanByTenantUnnest, type TenantScope } from "./tenant-scope";
import { attachDrillTenant, withTenantColumn } from "./tenantScopeQuery";
import { requireScopeForRequest } from "./tenantScopeRequest";

function metricTitle(metric: string) {
  return DRILLDOWN_METRICS[metric as keyof typeof DRILLDOWN_METRICS] || "Raw data";
}

function firstPresent(have: string[], candidates: string[]) {
  for (let i = 0; i < candidates.length; i++) {
    for (let j = 0; j < have.length; j++) {
      if (have[j] === candidates[i]) return candidates[i];
    }
  }
  return null;
}

export async function loadOpenOrderDrilldown(
  request: Request,
  dash: "orders" | "quotes",
  options?: {
    allRows?: boolean;
    salesmanScope?: import("./auth/salesmanFilter").SalesmanScope | null;
    scope?: TenantScope;
  }
) {
  const scope = await requireScopeForRequest(request, options && options.scope);
  const tenantTags = scope.tenantTags;
  const sm = salesmanByTenantUnnest(scope);
  const companyTag = scope.primary.tag;
  const sql = getSql();
  const sessionSalesmanScope = scope.mode === "combined" ? null : options && options.salesmanScope;
  const parsed = dash === "quotes" ? parseQuoteQuery(request, sessionSalesmanScope) : parseOpenOrderQuery(request, sessionSalesmanScope);
  const incomingQ = Object.assign({}, parsed, {
    companyTag: companyTag,
  });
  const incomingCustomer = incomingQ.customer;
  const q = await resolveDemoOpenOrderQuery(incomingQ);
  const { searchParams } = new URL(request.url);
  const metric = emptyToNull(searchParams.get("metric")) || (dash === "quotes" ? "quoted" : "openOrders");
  const orderNum = emptyToNull(searchParams.get("order") || searchParams.get("quote"));
  const period = emptyToNull(searchParams.get("period"));
  const quoteStatus =
    metric === "quoteFulfilled" ? "Converted" : metric === "quoteExpired" ? "Expired" : metric === "quoteOpen" ? "Open" : q.status;
  const expireDays = q.expireDays;
  const expireN = expireDays && expireDays !== "expired" ? parseInt(expireDays, 10) : NaN;
  const expireNParam = Number.isInteger(expireN) ? expireN : null;
  const rawPage = parseInt(searchParams.get("page") || "0", 10);
  const rawSize = parseInt(searchParams.get("pageSize") || "50", 10);
  const page = options?.allRows ? 0 : Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 0;
  const pageSize = options?.allRows
    ? EXPORT_ROW_MAX
    : Math.max(1, Math.min(Number.isNaN(rawSize) ? 50 : rawSize, 100));
  const offset = page * pageSize;
  const grain = metric === "lines" || orderNum ? "lines" : "headers";

  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const branchTenant = q.branchTenant;
  const warehouse = q.warehouse;
  const warehouseTenant = q.warehouseTenant;
  const writer = q.writer;
  const writerTenant = q.writerTenant;
  const customer = q.customer;
  const customerTenant = q.customerTenant;
  const shpvia = q.shpvia;
  const shpviaTenant = q.shpviaTenant;
  const product = q.product;
  const productTenant = q.productTenant || "";
  const state = q.state;
  const statusFilter = dash === "quotes" ? quoteStatus : q.status;
  const ageFilter = q.age;
  const backorderLines = isBackorderLineMode(searchParams.get("bo")) ? "1" : "";
  const notOnPo = isNotOnPoMode(searchParams.get("nopo")) ? "1" : "";

  const filters: string[] = [];
  if (startDate) filters.push(`${startDate} to ${endDate}`);
  if (salesman) filters.push(`Salesman: ${salesman}`);
  const branchCaption = taggedFilterCaption("Branch", branch, branchTenant);
  if (branchCaption) filters.push(branchCaption);
  const warehouseCaption = taggedFilterCaption("Warehouse", warehouse, warehouseTenant);
  if (warehouseCaption) filters.push(warehouseCaption);
  const writerCaption = taggedFilterCaption("Writer", writer, writerTenant);
  if (writerCaption) filters.push(writerCaption);
  if (customer) {
    const customerLabel =
      customer === DEMO_UNKNOWN_CUSTOMER
        ? incomingCustomer && isDemoCustomerFilterAlias(incomingCustomer)
          ? incomingCustomer
          : null
        : displayFilterLabel(incomingCustomer, customer);
    const customerCaption = taggedFilterCaption("Customer", customerLabel, customerTenant);
    if (customerCaption) filters.push(customerCaption);
  }
  const shpviaCaption = taggedFilterCaption("Ship via", shpvia, shpviaTenant);
  if (shpviaCaption) filters.push(shpviaCaption);
  const productCaption = taggedFilterCaption(
    "Product",
    displayFilterLabel(incomingQ.product, product),
    productTenant
  );
  if (productCaption) filters.push(productCaption);
  if (state) filters.push(`State: ${state}`);
  if (statusFilter) filters.push(`Status: ${statusFilter}`);
  if (ageFilter) filters.push(`Age: ${ageFilter}`);
  if (expireDays) filters.push(expireDays === "expired" ? "Expired quotes" : `Expiring in ${expireDays} days`);
  if (period) filters.push(`Period: ${period}`);
  if (orderNum) filters.push(dash === "quotes" ? `Quote: ${orderNum}` : `Order: ${orderNum}`);
  if (backorderLines) {
    filters.push(dash === "orders" && grain === "headers" ? "Backorder orders" : "Backorder lines");
  }
  if (notOnPo) filters.push("Not on PO");

  if (dash === "orders") {
    if (grain === "lines") {
      const rows = await sql`
        WITH bo AS (
          SELECT
            TRIM(d.tenant_id::text) as tenant_tag,
            NULLIF(TRIM(d."ORDER#"), '') as order_num,
            COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as bo_qty
          FROM public.nte_so_d d
          WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
            AND (
              ${product}::text IS NULL
              OR (
                (${productTenant}::text = '' OR TRIM(d.tenant_id::text) = ${productTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
                AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.OPEN"), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0
              )
            )
          GROUP BY 1, 2
        ),
        parsed AS (
          SELECT
            NULLIF(TRIM(h.order_num), '') as order_num,
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
            COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
            COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
            COALESCE(bo.bo_qty, 0) as bo_qty,
            CASE
              WHEN NULLIF(TRIM(h."date"), '') IS NULL THEN NULL
              WHEN TRIM(h."date") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h."date")::timestamp::date
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}'), 'MM-DD-YY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}\\.[0-9]{1,2}\\.[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}\\.[0-9]{1,2}\\.[0-9]{4}'), 'MM.DD.YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{8}'), 'YYYYMMDD')
              WHEN TRIM(h."date") ~ '^[0-9]{5}(\\.[0-9]+)?$' THEN DATE '1899-12-30' + FLOOR(TRIM(h."date")::numeric)::int
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{4}'), 'DD-Mon-YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{2}'), 'DD-Mon-YY')
              ELSE NULL
            END as ord_date
          FROM public.nte_so_h h
          LEFT JOIN bo ON bo.order_num = NULLIF(TRIM(h.order_num), '') AND bo.tenant_tag = TRIM(h.tenant_id::text)
          WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(h.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (
              ${branch}::text IS NULL
              OR (
                (${branchTenant}::text = '' OR TRIM(h.tenant_id::text) = ${branchTenant})
                AND COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch}
              )
            )
            AND (
              ${warehouse}::text IS NULL
              OR (
                (${warehouseTenant}::text = '' OR TRIM(h.tenant_id::text) = ${warehouseTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown')) = LOWER(${warehouse})
              )
            )
            AND (
              ${writer}::text IS NULL
              OR (
                (${writerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${writerTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer})
              )
            )
            AND (
              ${customer}::text IS NULL
              OR (
                (${customerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${customerTenant})
                AND (
                  LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
                  OR LOWER(COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), 'Unknown')) = LOWER(${customer})
                )
              )
            )
            AND (
              ${shpvia}::text IS NULL
              OR (
                (${shpviaTenant}::text = '' OR TRIM(h.tenant_id::text) = ${shpviaTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown')) = LOWER(${shpvia})
              )
            )
            AND (${state}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown')) = LOWER(${state}))
            AND (${product}::text IS NULL OR bo.order_num IS NOT NULL)
        ),
        computed AS (
          SELECT
            *,
            CASE WHEN bo_qty > 0 THEN 'Back Order' ELSE 'Shippable' END as status,
            CASE
              WHEN ord_date IS NULL THEN 'Unknown'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 30 THEN '0-30'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 60 THEN '31-60'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 90 THEN '61-90'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 150 THEN '91-150'
              ELSE '150+'
            END as age_bucket
          FROM parsed
          WHERE (${startDate}::date IS NULL OR ord_date BETWEEN ${startDate}::date AND ${endDate}::date)
        ),
        filtered AS (
          SELECT *
          FROM computed
          WHERE (${statusFilter}::text IS NULL OR status = ${statusFilter})
            AND (${ageFilter}::text IS NULL OR age_bucket = ${ageFilter})
            AND (${orderNum}::text IS NULL OR order_num = ${orderNum})
        )
        SELECT
          NULLIF(TRIM(d."ORDER#"), '') as order_num,
          f.tenant_tag,
          f.ord_date,
          f.customer,
          f.salesman,
          f.branch,
          f.status,
          NULLIF(TRIM(d."PROD"), '') as prod,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTYORD"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as qty_ord,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.OPEN"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as qty_open,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as qty_bo,
          CASE
            WHEN ${backorderLines}::text = '1' THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."NET.PRICE"), ',', ''), ' ', ''), '')::numeric, 0)
            ELSE COALESCE(
              NULLIF(REGEXP_REPLACE(TRIM(d."NET.PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
              NULLIF(REGEXP_REPLACE(TRIM(d."PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
              0
            )
          END as net_price,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."GP.DOLLARS"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as gp,
          COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), '') as line_whse,
          CASE
            WHEN ${backorderLines}::text = '1' THEN (
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)
              * COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."NET.PRICE"), ',', ''), ' ', ''), '')::numeric, 0)
            )
            ELSE (
              COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.OPEN"), '[,[:space:]]', '', 'g'), '')::numeric, 0)
              * COALESCE(
                  NULLIF(REGEXP_REPLACE(TRIM(d."NET.PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
                  NULLIF(REGEXP_REPLACE(TRIM(d."PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
                  0
                )
            )
          END as open_mdse,
          COUNT(*) OVER() as total_rows,
          COALESCE(SUM(
            CASE
              WHEN ${backorderLines}::text = '1' THEN (
                COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)
                * COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."NET.PRICE"), ',', ''), ' ', ''), '')::numeric, 0)
              )
              ELSE (
                COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.OPEN"), '[,[:space:]]', '', 'g'), '')::numeric, 0)
                * COALESCE(
                    NULLIF(REGEXP_REPLACE(TRIM(d."NET.PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
                    NULLIF(REGEXP_REPLACE(TRIM(d."PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
                    0
                  )
              )
            END
          ) OVER(), 0) as total_sales,
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."GP.DOLLARS"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) OVER(), 0) as total_gp
        FROM public.nte_so_d d
        INNER JOIN filtered f ON f.order_num = NULLIF(TRIM(d."ORDER#"), '') AND f.tenant_tag = TRIM(d.tenant_id::text)
        WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
          AND (
            ${product}::text IS NULL
            OR (
              (${productTenant}::text = '' OR TRIM(d.tenant_id::text) = ${productTenant})
              AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
            )
          )
          AND (
            ${backorderLines}::text = ''
            OR (
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) > 0
              AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
            )
          )
          AND (
            ${notOnPo}::text = ''
            OR NULLIF(TRIM(d."PO#"), '') IS NULL
          )
        ORDER BY f.ord_date DESC NULLS LAST, f.order_num DESC, d."PROD"
        LIMIT ${pageSize} OFFSET ${offset}
      `;

      const first = rows[0] || {};
      const boMode = backorderLines === "1";
      const notOnPoMode = notOnPo === "1";
      return {
        title: orderNum
          ? boMode
            ? `Order ${orderNum} backorder lines`
            : `Order ${orderNum} lines`
          : boMode && notOnPoMode
            ? "Backorder lines not on PO"
            : boMode
              ? "Backorder lines"
              : "Open order lines",
        subtitle: filters.length ? filters.join(" · ") : boMode ? "Live backorder line items" : "Open order line items",
        grain,
        dash,
        bo: backorderLines,
        amountLabel: boMode ? "BO $" : "Open Merchandise $",
        gpLabel: "GP $",
        totals: {
          rows: num(first.total_rows),
          revenue: num(first.total_sales),
          gp: num(first.total_gp),
        },
        columns: withTenantColumn(scope, [
          { key: "orderNum", label: "Order #" },
          { key: "ordDate", label: "Order Date", format: "date" },
          { key: "customer", label: "Customer" },
          { key: "prod", label: "Product" },
          { key: "qtyOrd", label: "Qty Ord", format: "number" },
          { key: "qtyOpen", label: "Qty Open", format: "number" },
          { key: "qtyBo", label: "Backordered quantity", format: "number" },
          { key: "netPrice", label: "Net Price", format: "money" },
          { key: "openMdse", label: boMode ? "BO $" : "Open Merchandise $", format: "money" },
          { key: "gp", label: "GP $", format: "money" },
          { key: "status", label: "Status" },
          { key: "lineWhse", label: "Line Whse" },
        ]),
        rows: rows.map((r: any) =>
          attachDrillTenant(
            scope,
            {
              orderNum: r.order_num,
              ordDate: r.ord_date,
              customer: r.customer,
              prod: r.prod,
              qtyOrd: num(r.qty_ord),
              qtyOpen: num(r.qty_open),
              qtyBo: num(r.qty_bo),
              netPrice: num(r.net_price),
              openMdse: num(r.open_mdse),
              gp: num(r.gp),
              status: r.status,
              lineWhse: r.line_whse,
            },
            String(r.tenant_tag || "")
          )
        ),
        page,
        pageSize,
        totalRows: num(first.total_rows),
      };
    }

    const rows = await sql`
      WITH bo AS (
        SELECT
          TRIM(d.tenant_id::text) as tenant_tag,
          NULLIF(TRIM(d."ORDER#"), '') as order_num,
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as bo_qty,
          COALESCE(SUM(
            COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.OPEN"), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            * COALESCE(
                NULLIF(REGEXP_REPLACE(TRIM(d."NET.PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
                NULLIF(REGEXP_REPLACE(TRIM(d."PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
                0
              )
          ), 0) as open_mdse,
          COALESCE(SUM(
            COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."GP.DOLLARS"), '[,[:space:]]', '', 'g'), '')::numeric, 0)
          ), 0) as open_gp
        FROM public.nte_so_d d
        WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
          AND (
            ${product}::text IS NULL
            OR (
              (${productTenant}::text = '' OR TRIM(d.tenant_id::text) = ${productTenant})
              AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
              AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.OPEN"), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0
            )
          )
        GROUP BY 1, 2
      ),
      parsed AS (
        SELECT
          NULLIF(TRIM(h.order_num), '') as order_num,
          TRIM(h.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
          NULLIF(TRIM(h.cust_num), '') as cust_num,
          COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
          COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
          COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown') as warehouse,
          COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as writer,
          COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown') as shpvia,
          UPPER(COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown')) as state,
          COALESCE(bo.open_mdse, 0) as sales,
          CASE
            WHEN ${product}::text IS NOT NULL THEN COALESCE(bo.open_mdse, 0)
            ELSE COALESCE(
              NULLIF(REGEXP_REPLACE(TRIM(h.open_amt), '[,[:space:]]', '', 'g'), '')::numeric,
              NULLIF(REGEXP_REPLACE(TRIM(h.ord_val), '[,[:space:]]', '', 'g'), '')::numeric,
              0
            )
          END as order_amt,
          CASE
            WHEN ${product}::text IS NOT NULL THEN COALESCE(bo.open_gp, 0)
            ELSE COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric, 0)
          END as gp,
          COALESCE(bo.bo_qty, 0) as bo_qty,
          CASE
            WHEN NULLIF(TRIM(h."date"), '') IS NULL THEN NULL
            WHEN TRIM(h."date") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h."date")::timestamp::date
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}'), 'MM-DD-YY')
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}\\.[0-9]{1,2}\\.[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}\\.[0-9]{1,2}\\.[0-9]{4}'), 'MM.DD.YYYY')
            WHEN TRIM(h."date") ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{8}'), 'YYYYMMDD')
            WHEN TRIM(h."date") ~ '^[0-9]{5}(\\.[0-9]+)?$' THEN DATE '1899-12-30' + FLOOR(TRIM(h."date")::numeric)::int
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{4}'), 'DD-Mon-YYYY')
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{2}'), 'DD-Mon-YY')
            ELSE NULL
          END as ord_date
        FROM public.nte_so_h h
        LEFT JOIN bo ON bo.order_num = NULLIF(TRIM(h.order_num), '') AND bo.tenant_tag = TRIM(h.tenant_id::text)
        WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(h.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (
              ${branch}::text IS NULL
              OR (
                (${branchTenant}::text = '' OR TRIM(h.tenant_id::text) = ${branchTenant})
                AND COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch}
              )
            )
          AND (
              ${warehouse}::text IS NULL
              OR (
                (${warehouseTenant}::text = '' OR TRIM(h.tenant_id::text) = ${warehouseTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown')) = LOWER(${warehouse})
              )
            )
          AND (
              ${writer}::text IS NULL
              OR (
                (${writerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${writerTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer})
              )
            )
          AND (
            ${customer}::text IS NULL
            OR (
              (${customerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${customerTenant})
              AND (
                LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
                OR LOWER(COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), 'Unknown')) = LOWER(${customer})
              )
            )
          )
          AND (
              ${shpvia}::text IS NULL
              OR (
                (${shpviaTenant}::text = '' OR TRIM(h.tenant_id::text) = ${shpviaTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown')) = LOWER(${shpvia})
              )
            )
          AND (${state}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown')) = LOWER(${state}))
          AND (${product}::text IS NULL OR bo.order_num IS NOT NULL)
      ),
      computed AS (
        SELECT
          *,
          CASE WHEN bo_qty > 0 THEN 'Back Order' ELSE 'Shippable' END as status,
          CASE
            WHEN ord_date IS NULL THEN 'Unknown'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 30 THEN '0-30'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 60 THEN '31-60'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 90 THEN '61-90'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 150 THEN '91-150'
            ELSE '150+'
          END as age_bucket
        FROM parsed
        WHERE (${startDate}::date IS NULL OR ord_date BETWEEN ${startDate}::date AND ${endDate}::date)
      ),
      filtered AS (
        SELECT *
        FROM computed
        WHERE (${statusFilter}::text IS NULL OR status = ${statusFilter})
          AND (${ageFilter}::text IS NULL OR age_bucket = ${ageFilter})
      )
      SELECT
        order_num,
        tenant_tag,
        ord_date,
        customer,
        cust_num,
        salesman,
        branch,
        warehouse,
        writer,
        shpvia,
        state,
        status,
        age_bucket,
        sales,
        order_amt,
        gp,
        COUNT(*) OVER() as total_rows,
        COALESCE(SUM(sales) OVER(), 0) as total_sales,
        COALESCE(SUM(gp) OVER(), 0) as total_gp
      FROM filtered
      ORDER BY ord_date DESC NULLS LAST, order_num DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `;

    const first = rows[0] || {};
    return {
      title: metricTitle(metric),
      subtitle: filters.length ? filters.join(" · ") : "Open order headers",
      grain,
      dash,
      bo: backorderLines,
      amountLabel: "Open Merchandise $",
      gpLabel: "Open GP $",
      totals: {
        rows: num(first.total_rows),
        revenue: num(first.total_sales),
        gp: num(first.total_gp),
      },
      columns: withTenantColumn(scope, [
        { key: "orderNum", label: "Order #" },
        { key: "ordDate", label: "Order Date", format: "date" },
        { key: "custNum", label: "Customer #" },
        { key: "customer", label: "Customer" },
        { key: "salesman", label: "Salesman" },
        { key: "branch", label: "Branch" },
        { key: "warehouse", label: "Warehouse" },
        { key: "writer", label: "Writer" },
        { key: "shpvia", label: "Ship Via" },
        { key: "state", label: "State" },
        { key: "status", label: "Status" },
        { key: "age", label: "Age" },
        { key: "openMdse", label: "Open Merchandise $", format: "money" },
        { key: "orderAmt", label: "Open Order $", format: "money" },
        { key: "gp", label: "Open GP $", format: "money" },
      ]),
      rows: rows.map((r: any) =>
        attachDrillTenant(
          scope,
          {
            orderNum: r.order_num,
            ordDate: r.ord_date,
            custNum: r.cust_num,
            customer: r.customer,
            salesman: r.salesman,
            branch: r.branch,
            warehouse: r.warehouse,
            writer: r.writer,
            shpvia: r.shpvia,
            state: r.state,
            status: r.status,
            age: r.age_bucket,
            openMdse: num(r.sales),
            orderAmt: num(r.order_amt),
            gp: num(r.gp),
          },
          String(r.tenant_tag || "")
        )
      ),
      page,
      pageSize,
      totalRows: num(first.total_rows),
    };
  }

  if (grain === "lines") {
    const colRows = await sql`
      SELECT a.attname as name
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = 'nte_quotes_d'
        AND a.attnum > 0
        AND NOT a.attisdropped
    `;
    const have = colRows.map((r: any) => String(r.name || ""));
    const quoted = firstPresent(have, ["ORDER#"]) != null;
    if (!quoted && firstPresent(have, ["order_num"]) == null) {
      throw new Error("Quote detail table has no order/quote key");
    }
    const rows = quoted
      ? await sql`
        WITH parsed AS (
          SELECT
            NULLIF(TRIM(h.order_num), '') as quote_num,
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
            COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
            COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
            (c.quote_num IS NOT NULL) as converted,
            CASE
              WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
              WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as quote_date,
            CASE
              WHEN NULLIF(TRIM(h.exp_date), '') IS NULL THEN NULL
              WHEN TRIM(h.exp_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.exp_date)::timestamp::date
              WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h.exp_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as exp_date
          FROM public.nte_quotes_h h
          LEFT JOIN (
            SELECT DISTINCT TRIM(tenant_id::text) as tenant_tag, NULLIF(TRIM(quote_num), '') as quote_num
            FROM public.nte_quotes_converted
            WHERE TRIM(tenant_id::text) = ANY(${tenantTags}::text[])
          ) c ON c.quote_num = NULLIF(TRIM(h.order_num), '') AND c.tenant_tag = TRIM(h.tenant_id::text)
          WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(h.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
              WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (
              ${branch}::text IS NULL
              OR (
                (${branchTenant}::text = '' OR TRIM(h.tenant_id::text) = ${branchTenant})
                AND COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch}
              )
            )
            AND (
              ${warehouse}::text IS NULL
              OR (
                (${warehouseTenant}::text = '' OR TRIM(h.tenant_id::text) = ${warehouseTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown')) = LOWER(${warehouse})
              )
            )
            AND (
              ${writer}::text IS NULL
              OR (
                (${writerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${writerTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer})
              )
            )
            AND (
              ${customer}::text IS NULL
              OR (
                (${customerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${customerTenant})
                AND (
                  LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
                  OR LOWER(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), 'Unknown')) = LOWER(${customer})
                )
              )
            )
            AND (
              ${shpvia}::text IS NULL
              OR (
                (${shpviaTenant}::text = '' OR TRIM(h.tenant_id::text) = ${shpviaTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown')) = LOWER(${shpvia})
              )
            )
        ),
        computed AS (
          SELECT
            *,
            CASE WHEN converted THEN 'Converted' WHEN exp_date IS NOT NULL AND exp_date < (now() AT TIME ZONE 'America/New_York')::date THEN 'Expired' ELSE 'Open' END as status,
            CASE WHEN exp_date IS NULL THEN NULL ELSE (exp_date - (now() AT TIME ZONE 'America/New_York')::date) END as days_left
          FROM parsed
        ),
        filtered AS (
          SELECT *
          FROM computed
          WHERE (${statusFilter}::text IS NULL OR status = ${statusFilter})
            AND (
              ${expireDays}::text IS NULL
              OR (${expireDays} = 'expired' AND status = 'Expired')
              OR (
                ${expireNParam}::int IS NOT NULL
                AND status = 'Open'
                AND days_left IS NOT NULL
                AND days_left >= 0
                AND days_left <= ${expireNParam}
              )
            )
            AND (${period}::text IS NULL OR (
              quote_date IS NOT NULL AND (
                CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(quote_date, 'YYYY') ELSE TO_CHAR(quote_date, 'YYYY-MM') END
              ) = ${period}
            ))
            AND (${orderNum}::text IS NULL OR quote_num = ${orderNum})
        )
        SELECT
          NULLIF(TRIM(d."ORDER#"), '') as quote_num,
          f.tenant_tag,
          f.quote_date,
          f.customer,
          f.salesman,
          f.branch,
          f.status,
          NULLIF(TRIM(d."PROD"), '') as prod,
          NULL as prod_desc,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTYORD"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as qty,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.OPEN"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as qty_open,
          COALESCE(
            NULLIF(REGEXP_REPLACE(TRIM(d."NET.PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
            NULLIF(REGEXP_REPLACE(TRIM(d."PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
            0
          ) as price,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."GP.DOLLARS"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as gp,
          COUNT(*) OVER() as total_rows,
          COALESCE(SUM(
            COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.OPEN"), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            * COALESCE(
                NULLIF(REGEXP_REPLACE(TRIM(d."NET.PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
                NULLIF(REGEXP_REPLACE(TRIM(d."PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
                0
              )
          ) OVER(), 0) as total_sales,
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."GP.DOLLARS"), '[,[:space:]]', '', 'g'), '')::numeric, 0)) OVER(), 0) as total_gp
        FROM public.nte_quotes_d d
        INNER JOIN filtered f ON f.quote_num = NULLIF(TRIM(d."ORDER#"), '') AND f.tenant_tag = TRIM(d.tenant_id::text)
        WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        ORDER BY f.quote_date DESC NULLS LAST, f.quote_num DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `
      : await sql`
        WITH parsed AS (
          SELECT
            NULLIF(TRIM(h.order_num), '') as quote_num,
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
            COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
            COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
            (c.quote_num IS NOT NULL) as converted,
            CASE
              WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
              WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as quote_date,
            CASE
              WHEN NULLIF(TRIM(h.exp_date), '') IS NULL THEN NULL
              WHEN TRIM(h.exp_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.exp_date)::timestamp::date
              WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h.exp_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as exp_date
          FROM public.nte_quotes_h h
          LEFT JOIN (
            SELECT DISTINCT TRIM(tenant_id::text) as tenant_tag, NULLIF(TRIM(quote_num), '') as quote_num
            FROM public.nte_quotes_converted
            WHERE TRIM(tenant_id::text) = ANY(${tenantTags}::text[])
          ) c ON c.quote_num = NULLIF(TRIM(h.order_num), '') AND c.tenant_tag = TRIM(h.tenant_id::text)
          WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(h.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
              WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (
              ${branch}::text IS NULL
              OR (
                (${branchTenant}::text = '' OR TRIM(h.tenant_id::text) = ${branchTenant})
                AND COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch}
              )
            )
            AND (
              ${warehouse}::text IS NULL
              OR (
                (${warehouseTenant}::text = '' OR TRIM(h.tenant_id::text) = ${warehouseTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown')) = LOWER(${warehouse})
              )
            )
            AND (
              ${writer}::text IS NULL
              OR (
                (${writerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${writerTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer})
              )
            )
            AND (
              ${customer}::text IS NULL
              OR (
                (${customerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${customerTenant})
                AND (
                  LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
                  OR LOWER(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), 'Unknown')) = LOWER(${customer})
                )
              )
            )
            AND (
              ${shpvia}::text IS NULL
              OR (
                (${shpviaTenant}::text = '' OR TRIM(h.tenant_id::text) = ${shpviaTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown')) = LOWER(${shpvia})
              )
            )
        ),
        computed AS (
          SELECT
            *,
            CASE WHEN converted THEN 'Converted' WHEN exp_date IS NOT NULL AND exp_date < (now() AT TIME ZONE 'America/New_York')::date THEN 'Expired' ELSE 'Open' END as status,
            CASE WHEN exp_date IS NULL THEN NULL ELSE (exp_date - (now() AT TIME ZONE 'America/New_York')::date) END as days_left
          FROM parsed
        ),
        filtered AS (
          SELECT *
          FROM computed
          WHERE (${statusFilter}::text IS NULL OR status = ${statusFilter})
            AND (
              ${expireDays}::text IS NULL
              OR (${expireDays} = 'expired' AND status = 'Expired')
              OR (
                ${expireNParam}::int IS NOT NULL
                AND status = 'Open'
                AND days_left IS NOT NULL
                AND days_left >= 0
                AND days_left <= ${expireNParam}
              )
            )
            AND (${period}::text IS NULL OR (
              quote_date IS NOT NULL AND (
                CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(quote_date, 'YYYY') ELSE TO_CHAR(quote_date, 'YYYY-MM') END
              ) = ${period}
            ))
            AND (${orderNum}::text IS NULL OR quote_num = ${orderNum})
        )
        SELECT
          NULLIF(TRIM(d.order_num), '') as quote_num,
          f.tenant_tag,
          f.quote_date,
          f.customer,
          f.salesman,
          f.branch,
          f.status,
          NULLIF(TRIM(d.prod), '') as prod,
          NULL as prod_desc,
          0 as qty,
          0 as qty_open,
          0 as price,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d.gp_dollars::text), '[,[:space:]]', '', 'g'), '')::numeric, 0) as gp,
          COUNT(*) OVER() as total_rows,
          0 as total_sales,
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d.gp_dollars::text), '[,[:space:]]', '', 'g'), '')::numeric, 0)) OVER(), 0) as total_gp
        FROM public.nte_quotes_d d
        INNER JOIN filtered f ON f.quote_num = NULLIF(TRIM(d.order_num), '') AND f.tenant_tag = TRIM(d.tenant_id::text)
        WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        ORDER BY f.quote_date DESC NULLS LAST, f.quote_num DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `;

    const first = rows[0] || {};
    return {
      title: orderNum ? `Quote ${orderNum} lines` : "Quote lines",
      subtitle: filters.length ? filters.join(" · ") : "Quote line items",
      grain,
      dash,
      amountLabel: "Line $",
      gpLabel: "GP $",
      totals: {
        rows: num(first.total_rows),
        revenue: num(first.total_sales),
        gp: num(first.total_gp),
      },
      columns: withTenantColumn(scope, [
        { key: "quoteNum", label: "Quote #" },
        { key: "quoteDate", label: "Quote Date", format: "date" },
        { key: "customer", label: "Customer" },
        { key: "prod", label: "Product" },
        { key: "prodDesc", label: "Description" },
        { key: "qty", label: "Qty", format: "number" },
        { key: "qtyOpen", label: "Qty Open", format: "number" },
        { key: "price", label: "Price", format: "money" },
        { key: "gp", label: "GP $", format: "money" },
        { key: "status", label: "Status" },
      ]),
      rows: rows.map((r: any) =>
        attachDrillTenant(
          scope,
          {
            quoteNum: r.quote_num,
            quoteDate: r.quote_date,
            customer: r.customer,
            prod: r.prod,
            prodDesc: r.prod_desc,
            qty: num(r.qty),
            qtyOpen: num(r.qty_open),
            price: num(r.price),
            gp: num(r.gp),
            status: r.status,
          },
          String(r.tenant_tag || "")
        )
      ),
      page,
      pageSize,
      totalRows: num(first.total_rows),
    };
  }

  const rows = await sql`
    WITH parsed AS (
      SELECT
        NULLIF(TRIM(h.order_num), '') as quote_num,
        TRIM(h.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
        COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
        COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
        COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown') as warehouse,
        COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as writer,
        COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown') as shpvia,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_tot), '[,[:space:]]', '', 'g'), '')::numeric, 0) as sales,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.gp), '[,[:space:]]', '', 'g'), '')::numeric, 0) as gp,
        (c.quote_num IS NOT NULL) as converted,
        CASE
          WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
          WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
          WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
          WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
          WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
          WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
          ELSE NULL
        END as quote_date,
        CASE
          WHEN NULLIF(TRIM(h.exp_date), '') IS NULL THEN NULL
          WHEN TRIM(h.exp_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.exp_date)::timestamp::date
          WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
          WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
          WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
          WHEN TRIM(h.exp_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{8}'), 'YYYYMMDD')
          ELSE NULL
        END as exp_date
      FROM public.nte_quotes_h h
      LEFT JOIN (
        SELECT DISTINCT TRIM(tenant_id::text) as tenant_tag, NULLIF(TRIM(quote_num), '') as quote_num
        FROM public.nte_quotes_converted
        WHERE TRIM(tenant_id::text) = ANY(${tenantTags}::text[])
      ) c ON c.quote_num = NULLIF(TRIM(h.order_num), '') AND c.tenant_tag = TRIM(h.tenant_id::text)
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(h.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
        AND (${startDate}::date IS NULL OR (
        CASE
          WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
          WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
          WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
          WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
          WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
          WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
          ELSE NULL
        END
      ) BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (
              ${branch}::text IS NULL
              OR (
                (${branchTenant}::text = '' OR TRIM(h.tenant_id::text) = ${branchTenant})
                AND COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch}
              )
            )
        AND (
              ${warehouse}::text IS NULL
              OR (
                (${warehouseTenant}::text = '' OR TRIM(h.tenant_id::text) = ${warehouseTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown')) = LOWER(${warehouse})
              )
            )
        AND (
              ${writer}::text IS NULL
              OR (
                (${writerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${writerTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer})
              )
            )
        AND (
          ${customer}::text IS NULL
          OR (
            (${customerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${customerTenant})
            AND (
              LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), 'Unknown')) = LOWER(${customer})
            )
          )
        )
        AND (
              ${shpvia}::text IS NULL
              OR (
                (${shpviaTenant}::text = '' OR TRIM(h.tenant_id::text) = ${shpviaTenant})
                AND LOWER(COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown')) = LOWER(${shpvia})
              )
            )
    ),
    computed AS (
      SELECT
        *,
        CASE WHEN converted THEN 'Converted' WHEN exp_date IS NOT NULL AND exp_date < (now() AT TIME ZONE 'America/New_York')::date THEN 'Expired' ELSE 'Open' END as status,
        CASE WHEN exp_date IS NULL THEN NULL ELSE (exp_date - (now() AT TIME ZONE 'America/New_York')::date) END as days_left
      FROM parsed
    ),
    filtered AS (
      SELECT *
      FROM computed
      WHERE (${statusFilter}::text IS NULL OR status = ${statusFilter})
        AND (
          ${expireDays}::text IS NULL
          OR (${expireDays} = 'expired' AND status = 'Expired')
          OR (
            ${expireNParam}::int IS NOT NULL
            AND status = 'Open'
            AND days_left IS NOT NULL
            AND days_left >= 0
            AND days_left <= ${expireNParam}
          )
        )
        AND (${period}::text IS NULL OR (
          quote_date IS NOT NULL AND (
            CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(quote_date, 'YYYY') ELSE TO_CHAR(quote_date, 'YYYY-MM') END
          ) = ${period}
        ))
    )
    SELECT
      quote_num,
      tenant_tag,
      quote_date,
      exp_date,
      customer,
      cust_num,
      salesman,
      branch,
      warehouse,
      writer,
      shpvia,
      status,
      days_left,
      sales,
      gp,
      COUNT(*) OVER() as total_rows,
      COALESCE(SUM(sales) OVER(), 0) as total_sales,
      COALESCE(SUM(gp) OVER(), 0) as total_gp
    FROM filtered
    ORDER BY quote_date DESC NULLS LAST, quote_num DESC
    LIMIT ${pageSize} OFFSET ${offset}
  `;

  const first = rows[0] || {};
  return {
    title: metricTitle(metric),
    subtitle: filters.length ? filters.join(" · ") : "Quote headers",
    grain,
    dash,
    amountLabel: "Quoted $",
    gpLabel: "Quoted GP $",
    totals: {
      rows: num(first.total_rows),
      revenue: num(first.total_sales),
      gp: num(first.total_gp),
    },
    columns: withTenantColumn(scope, [
      { key: "quoteNum", label: "Quote #" },
      { key: "quoteDate", label: "Quote Date", format: "date" },
      { key: "expDate", label: "Expire Date", format: "date" },
      { key: "custNum", label: "Customer #" },
      { key: "customer", label: "Customer" },
      { key: "salesman", label: "Salesman" },
      { key: "branch", label: "Branch" },
      { key: "warehouse", label: "Warehouse" },
      { key: "writer", label: "Writer" },
      { key: "shpvia", label: "Ship Via" },
      { key: "status", label: "Status" },
      { key: "daysLeft", label: "Days Left", format: "number" },
      { key: "quoted", label: "Quoted $", format: "money" },
      { key: "gp", label: "GP $", format: "money" },
    ]),
    rows: rows.map((r: any) =>
      attachDrillTenant(
        scope,
        {
          quoteNum: r.quote_num,
          quoteDate: r.quote_date,
          expDate: r.exp_date,
          custNum: r.cust_num,
          customer: r.customer,
          salesman: r.salesman,
          branch: r.branch,
          warehouse: r.warehouse,
          writer: r.writer,
          shpvia: r.shpvia,
          status: r.status,
          daysLeft: r.days_left == null ? null : num(r.days_left),
          quoted: num(r.sales),
          gp: num(r.gp),
        },
        String(r.tenant_tag || "")
      )
    ),
    page,
    pageSize,
    totalRows: num(first.total_rows),
  };
}
