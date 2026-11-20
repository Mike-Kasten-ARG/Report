import { getSql } from "../../lib/db";
import {
  OPEN_ORDERS_FAILED,
  presentFilterCatalog,
  tenantScopeFailedResponse,
} from "../../lib/openOrderCombinedFilters";
import { num, parseOpenOrderQuery } from "../../lib/openOrderQuery";
import { querySalesmanScope, requireApiTenantScope, salesmanByTenantUnnest, withProductExclusions } from "../../lib/tenant-scope";
import { demoJson } from "../../lib/demo/session";
import { resolveDemoOpenOrderQuery } from "../../lib/demo/resolveIdentityFilter";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";
import { restateOpenOrders } from "../../lib/whatIf/restate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const tenantTags = scope.tenantTags;
    const sm = salesmanByTenantUnnest(scope);
    const salesmanScope = scope.mode === "combined" ? null : querySalesmanScope(scope);
    const companyTag = scope.primary.tag;
    const sql = getSql();
    const q = await resolveDemoOpenOrderQuery(
      Object.assign({}, parseOpenOrderQuery(request, salesmanScope), { companyTag: companyTag })
    );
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
    const combined = scope.mode === "combined";
    const statusFilter = q.status;
    const ageFilter = q.age;

    const [scales, factRows, warehouseRows, writerRows, customerRows, shipviaRows] = await Promise.all([
      loadWhatIfScales(request),
      sql`
        WITH bo AS (
          SELECT
            TRIM(d.tenant_id::text) as tenant_tag,
            NULLIF(TRIM(d."ORDER#"), '') as order_num,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as bo_qty,
            COALESCE(SUM(
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.OPEN"), ',', ''), ' ', ''), '')::numeric, 0)
              * COALESCE(
                  NULLIF(REPLACE(REPLACE(TRIM(d."NET.PRICE"), ',', ''), ' ', ''), '')::numeric,
                  NULLIF(REPLACE(REPLACE(TRIM(d."PRICE"), ',', ''), ' ', ''), '')::numeric,
                  0
                )
            ), 0) as open_mdse,
            COALESCE(SUM(
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."GP.DOLLARS"), ',', ''), ' ', ''), '')::numeric, 0)
            ), 0) as open_gp
          FROM public.nte_so_d d
          WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
            AND (
              ${product}::text IS NULL
              OR (
                (${productTenant}::text = '' OR LOWER(TRIM(d.tenant_id::text)) = LOWER(${productTenant}))
                AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
                AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.OPEN"), ',', ''), ' ', ''), '')::numeric, 0) > 0
              )
            )
          GROUP BY 1, 2
        ),
        parsed AS (
          SELECT
            COALESCE(bo.open_mdse, 0) as sales,
            CASE
              WHEN ${product}::text IS NOT NULL THEN COALESCE(bo.open_mdse, 0)
              ELSE COALESCE(
                NULLIF(REPLACE(REPLACE(TRIM(h.open_amt), ',', ''), ' ', ''), '')::numeric,
                NULLIF(REPLACE(REPLACE(TRIM(h.ord_val), ',', ''), ' ', ''), '')::numeric,
                0
              )
            END as order_amt,
            CASE
              WHEN ${product}::text IS NOT NULL THEN COALESCE(bo.open_gp, 0)
              ELSE COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, 0)
            END as gp,
            COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
            UPPER(COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown')) as state,
            COALESCE(bo.bo_qty, 0) as bo_qty,
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
            CASE
              WHEN NULLIF(TRIM(h."date"), '') IS NULL THEN NULL
              WHEN TRIM(h."date") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h."date")::timestamp::date
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}'), 'MM-DD-YY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}\\.[0-9]{1,2}\\.[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}\\.[0-9]{1,2}\\.[0-9]{4}'), 'MM.DD.YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{8}'), 'YYYYMMDD')
              WHEN TRIM(h."date") ~ '^[0-9]{5}(\.[0-9]+)?$' THEN DATE '1899-12-30' + FLOOR(TRIM(h."date")::numeric)::int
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
        dated AS (
          SELECT *
          FROM parsed
          WHERE (${startDate}::date IS NULL OR ord_date BETWEEN ${startDate}::date AND ${endDate}::date)
        ),
        computed AS (
          SELECT
            sales,
            order_amt,
            gp,
            branch,
            state,
            tenant_tag,
            customer,
            CASE WHEN bo_qty > 0 THEN 'Back Order' ELSE 'Shippable' END as status,
            CASE
              WHEN ord_date IS NULL THEN 'Unknown'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 30 THEN '0-30'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 60 THEN '31-60'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 90 THEN '61-90'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 150 THEN '91-150'
              ELSE '150+'
            END as age_bucket
          FROM dated
        ),
        filtered AS (
          SELECT *
          FROM computed
          WHERE (${statusFilter}::text IS NULL OR status = ${statusFilter})
            AND (${ageFilter}::text IS NULL OR age_bucket = ${ageFilter})
        )
        SELECT kind, label, n, sales, order_amt, gp, tenant_tag
        FROM (
          SELECT
            'kpi' as kind,
            'all' as label,
            COUNT(*)::numeric as n,
            COALESCE(SUM(sales), 0) as sales,
            COALESCE(SUM(order_amt), 0) as order_amt,
            COALESCE(SUM(gp), 0) as gp,
            NULL::text as tenant_tag
          FROM filtered
          UNION ALL
          SELECT 'status', status, COUNT(*)::numeric, COALESCE(SUM(sales), 0), COALESCE(SUM(order_amt), 0), COALESCE(SUM(gp), 0), NULL::text
          FROM filtered
          GROUP BY status
          UNION ALL
          SELECT 'branch', branch, COUNT(*)::numeric, COALESCE(SUM(sales), 0), COALESCE(SUM(order_amt), 0), COALESCE(SUM(gp), 0), tenant_tag
          FROM filtered
          GROUP BY tenant_tag, branch
          UNION ALL
          SELECT 'age', age_bucket, COUNT(*)::numeric, COALESCE(SUM(sales), 0), COALESCE(SUM(order_amt), 0), COALESCE(SUM(gp), 0), NULL::text
          FROM filtered
          GROUP BY age_bucket
          UNION ALL
          SELECT 'state', state, COUNT(*)::numeric, COALESCE(SUM(order_amt), 0), COALESCE(SUM(order_amt), 0), COALESCE(SUM(gp), 0), NULL::text
          FROM filtered
          GROUP BY state
          UNION ALL
          SELECT 'top-customer', t.customer, t.n, t.sales, t.order_amt, t.gp, t.tenant_tag
          FROM (
            SELECT customer, tenant_tag, COUNT(*)::numeric as n, COALESCE(SUM(sales), 0) as sales, COALESCE(SUM(order_amt), 0) as order_amt, COALESCE(SUM(gp), 0) as gp
            FROM filtered
            GROUP BY tenant_tag, customer
            ORDER BY SUM(sales) DESC
            LIMIT 1
          ) t
          UNION ALL
          SELECT 'margin-high', 'high',
            COUNT(*) FILTER (WHERE f.sales > 0 AND f.gp >= f.sales * (CASE WHEN h.sales = 0 THEN 0 ELSE h.gp / h.sales END))::numeric,
            COALESCE(SUM(f.sales) FILTER (WHERE f.sales > 0 AND f.gp >= f.sales * (CASE WHEN h.sales = 0 THEN 0 ELSE h.gp / h.sales END)), 0),
            COALESCE(SUM(f.order_amt) FILTER (WHERE f.sales > 0 AND f.gp >= f.sales * (CASE WHEN h.sales = 0 THEN 0 ELSE h.gp / h.sales END)), 0),
            COALESCE(SUM(f.gp) FILTER (WHERE f.sales > 0 AND f.gp >= f.sales * (CASE WHEN h.sales = 0 THEN 0 ELSE h.gp / h.sales END)), 0),
            NULL::text
          FROM filtered f
          CROSS JOIN (SELECT COALESCE(SUM(sales), 0) as sales, COALESCE(SUM(gp), 0) as gp FROM filtered) h
        ) x
      `,
      sql`
        SELECT DISTINCT
          TRIM(h.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown') as label
        FROM public.nte_so_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      ORDER BY 1, 2
        LIMIT 200
      `,
      sql`
        SELECT DISTINCT
          TRIM(h.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as label
        FROM public.nte_so_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      ORDER BY 1, 2
        LIMIT 200
      `,
      sql`
        SELECT DISTINCT
          TRIM(h.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
        FROM public.nte_so_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      ORDER BY 1, 2
        LIMIT 400
      `,
      sql`
        SELECT DISTINCT
          TRIM(h.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown') as label
        FROM public.nte_so_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      ORDER BY 1, 2
        LIMIT 200
      `,
    ]);

    const kpi = { orders: 0, sales: 0, orderAmt: 0, gp: 0 };
    const status: { label: string; value: number; sales?: number; gp?: number }[] = [];
    const branches: { label: string; value: number; tenant?: string }[] = [];
    const ageMap: Record<string, { value: number; sales: number; gp: number }> = {};
    const map: { state: string; total: number; count: number; avg: number }[] = [];
    let topCustomer: { name: string; sales: number; gp: number; orders: number } | null = null;
    let marginHigh: { sales: number; gp: number; orders: number } | null = null;

    for (let i = 0; i < factRows.length; i++) {
      const row = factRows[i];
      const kind = String(row.kind || "");
      const label = String(row.label || "Unknown");
      const count = num(row.n);
      const sales = num(row.sales);
      const orderAmt = num(row.order_amt);
      if (kind === "kpi") {
        kpi.orders = count;
        kpi.sales = sales;
        kpi.orderAmt = orderAmt;
        kpi.gp = num(row.gp);
      } else if (kind === "status") {
        status.push({ label: label, value: count, sales: sales, gp: num(row.gp) });
      } else if (kind === "top-customer") {
        topCustomer = { name: label, sales: sales, gp: num(row.gp), orders: count };
      } else if (kind === "margin-high") {
        marginHigh = { sales: sales, gp: num(row.gp), orders: count };
      } else if (kind === "branch") {
        const item: { label: string; value: number; tenant?: string } = { label: label, value: count };
        if (scope.mode === "combined") item.tenant = String(row.tenant_tag || "");
        branches.push(item);
      } else if (kind === "age") {
        ageMap[label] = { value: count, sales: sales, gp: num(row.gp) };
      } else if (kind === "state") {
        map.push({
          state: label,
          total: orderAmt,
          count: count,
          avg: count ? orderAmt / count : 0,
        });
      }
    }

    branches.sort((a, b) => b.value - a.value);
    const aging = ["0-30", "31-60", "61-90", "91-150", "150+", "Unknown"]
      .map((label) => {
        const row = ageMap[label];
        return {
          label: label + " Days",
          value: row ? row.value : 0,
          sales: row ? row.sales : 0,
          gp: row ? row.gp : 0,
        };
      })
      .filter((row) => row.value > 0);

    const payload = withProductExclusions(
      {
        kpis: kpi,
        status: status,
        branches: branches,
        aging: aging,
        map: map,
        topCustomer: topCustomer,
        marginHigh: marginHigh,
        warehouses: presentFilterCatalog(warehouseRows, combined),
        writers: presentFilterCatalog(writerRows, combined),
        customers: presentFilterCatalog(customerRows, combined),
        shipvias: presentFilterCatalog(shipviaRows, combined),
      },
      scoped.productExclusions
    );
    return demoJson(scales ? restateOpenOrders(payload, scales) : payload);
  } catch (e: unknown) {
    return tenantScopeFailedResponse(e, OPEN_ORDERS_FAILED);
  }
}
