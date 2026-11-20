import { getSql } from "../../../lib/db";
import { BACKORDERS_FAILED, presentWriterCatalog } from "../../../lib/backorderReport";
import { tenantScopeFailedResponse } from "../../../lib/openOrderCombinedFilters";
import { formatSeasonalSalesmanLabel } from "../../../lib/seasonalSalesmanLabel";
import { num, parseOpenOrderQuery } from "../../../lib/openOrderQuery";
import { querySalesmanScope, requireApiTenantScope, salesmanByTenantUnnest, withProductExclusions } from "../../../lib/tenant-scope";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoOpenOrderQuery } from "../../../lib/demo/resolveIdentityFilter";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateBackorders } from "../../../lib/whatIf/restate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type NameRow = { tenant_tag?: unknown; slsman?: unknown; name?: unknown };

function salesmanNameMap(rows: NameRow[] | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const tag = String(list[i].tenant_tag || "").trim().toLowerCase();
    const code = String(list[i].slsman || "").trim();
    const name = String(list[i].name || "").trim();
    if (!tag || !code) continue;
    const key = tag + "\0" + code.toLowerCase();
    if (!out[key] && name) out[key] = name;
  }
  return out;
}

function lookupSalesmanName(map: Record<string, string>, tag: string, code: string): string {
  return map[String(tag || "").trim().toLowerCase() + "\0" + String(code || "").trim().toLowerCase()] || "";
}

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
    const state = q.state;
    const combined = scope.mode === "combined";
    const ageFilter = q.age;

    const [scales, factRows, writerRows, salesmanCodeRows, salesmanNameRows] = await Promise.all([
      loadWhatIfScales(request),
      sql`
        WITH lines AS (
          SELECT
            TRIM(d.tenant_id::text) as tenant_tag,
            NULLIF(TRIM(d."ORDER#"), '') as order_num,
            COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as slsman,
            COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as writer,
            COALESCE(NULLIF(TRIM(h.oper_name), ''), '') as oper_name,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) as qty_bo,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."NET.PRICE"), ',', ''), ' ', ''), '')::numeric, 0) as net_price,
            CASE WHEN NULLIF(TRIM(d."PO#"), '') IS NULL THEN 1 ELSE 0 END as not_on_po,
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
          FROM public.nte_so_d d
          INNER JOIN public.nte_so_h h ON NULLIF(TRIM(h.order_num), '') = NULLIF(TRIM(d."ORDER#"), '') AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text)
          WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
            AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) > 0
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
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
            AND (${startDate}::date IS NULL OR (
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
              END
            ) BETWEEN ${startDate}::date AND ${endDate}::date)
        ),
        aged AS (
          SELECT
            tenant_tag,
            order_num,
            slsman,
            writer,
            oper_name,
            qty_bo,
            net_price,
            not_on_po,
            qty_bo * net_price as bo_dollars,
            CASE WHEN net_price = 0 THEN 1 ELSE 0 END as zero_price,
            CASE WHEN ord_date IS NULL THEN NULL ELSE GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) END as age_days,
            CASE
              WHEN ord_date IS NULL THEN 'Unknown'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 30 THEN '0-30'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 60 THEN '31-60'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 90 THEN '61-90'
              WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - ord_date) <= 150 THEN '91-150'
              ELSE '150+'
            END as age_bucket
          FROM lines
        ),
        filtered AS (
          SELECT *
          FROM aged
          WHERE (${ageFilter}::text IS NULL OR age_bucket = ${ageFilter})
        ),
        order_age AS (
          SELECT tenant_tag, order_num, MAX(age_days) as age_days
          FROM filtered
          WHERE age_days IS NOT NULL
          GROUP BY tenant_tag, order_num
        ),
        salesman_order_age AS (
          SELECT tenant_tag, slsman, AVG(age_days) as avg_age
          FROM (
            SELECT tenant_tag, slsman, order_num, MAX(age_days) as age_days
            FROM filtered
            WHERE age_days IS NOT NULL
            GROUP BY tenant_tag, slsman, order_num
          ) s
          GROUP BY tenant_tag, slsman
        ),
        writer_order_age AS (
          SELECT tenant_tag, writer, AVG(age_days) as avg_age
          FROM (
            SELECT tenant_tag, writer, order_num, MAX(age_days) as age_days
            FROM filtered
            WHERE age_days IS NOT NULL
            GROUP BY tenant_tag, writer, order_num
          ) w
          GROUP BY tenant_tag, writer
        )
        SELECT kind, tenant_tag, code, name, lines, qty, dollars, orders, avg_age, zero_price_lines, not_on_po_lines, not_on_po_qty, not_on_po_dollars
        FROM (
          SELECT
            'kpi' as kind,
            NULL::text as tenant_tag,
            'all' as code,
            '' as name,
            COUNT(*)::numeric as lines,
            COALESCE(SUM(qty_bo), 0) as qty,
            COALESCE(SUM(bo_dollars), 0) as dollars,
            COUNT(DISTINCT tenant_tag || '|' || COALESCE(order_num, ''))::numeric as orders,
            (SELECT AVG(age_days) FROM order_age) as avg_age,
            COALESCE(SUM(zero_price), 0) as zero_price_lines,
            COALESCE(SUM(not_on_po), 0) as not_on_po_lines,
            COALESCE(SUM(CASE WHEN not_on_po = 1 THEN qty_bo ELSE 0 END), 0) as not_on_po_qty,
            COALESCE(SUM(CASE WHEN not_on_po = 1 THEN bo_dollars ELSE 0 END), 0) as not_on_po_dollars
          FROM filtered
          UNION ALL
          SELECT
            'salesman',
            f.tenant_tag,
            f.slsman,
            '',
            COUNT(*)::numeric,
            COALESCE(SUM(f.qty_bo), 0),
            COALESCE(SUM(f.bo_dollars), 0),
            COUNT(DISTINCT f.order_num)::numeric,
            MAX(soa.avg_age),
            COALESCE(SUM(f.zero_price), 0),
            0::numeric,
            0::numeric,
            0::numeric
          FROM filtered f
          LEFT JOIN salesman_order_age soa ON soa.tenant_tag = f.tenant_tag AND soa.slsman = f.slsman
          GROUP BY f.tenant_tag, f.slsman
          UNION ALL
          SELECT
            'writer',
            f.tenant_tag,
            f.writer,
            MAX(f.oper_name),
            COUNT(*)::numeric,
            COALESCE(SUM(f.qty_bo), 0),
            COALESCE(SUM(f.bo_dollars), 0),
            COUNT(DISTINCT f.order_num)::numeric,
            MAX(woa.avg_age),
            COALESCE(SUM(f.zero_price), 0),
            0::numeric,
            0::numeric,
            0::numeric
          FROM filtered f
          LEFT JOIN writer_order_age woa ON woa.tenant_tag = f.tenant_tag AND woa.writer = f.writer
          GROUP BY f.tenant_tag, f.writer
        ) x
      `,
      sql`
        SELECT tenant_tag, label, name
        FROM (
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as label,
            MAX(COALESCE(NULLIF(TRIM(h.oper_name), ''), '')) as name,
            ROW_NUMBER() OVER (
              PARTITION BY TRIM(h.tenant_id::text)
              ORDER BY COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')
            ) as rn
          FROM public.nte_so_d d
          INNER JOIN public.nte_so_h h ON NULLIF(TRIM(h.order_num), '') = NULLIF(TRIM(d."ORDER#"), '') AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text)
          WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
            AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) > 0
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(h.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            )
          GROUP BY TRIM(h.tenant_id::text), COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')
        ) writers
        WHERE rn <= 200
        ORDER BY 1, 2
      `,
      sql`
        SELECT tenant_tag, slsman
        FROM (
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as slsman,
            ROW_NUMBER() OVER (
              PARTITION BY TRIM(h.tenant_id::text)
              ORDER BY COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')
            ) as rn
          FROM public.nte_so_d d
          INNER JOIN public.nte_so_h h ON NULLIF(TRIM(h.order_num), '') = NULLIF(TRIM(d."ORDER#"), '') AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text)
          WHERE TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
            AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) > 0
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(h.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            )
          GROUP BY TRIM(h.tenant_id::text), COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')
        ) salesmen
        WHERE rn <= 200
        ORDER BY 1, 2
      `,
      sql`
        SELECT
          TRIM(h.tenant_id::text) as tenant_tag,
          NULLIF(TRIM(h.slsman), '') as slsman,
          MAX(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), '')) as name
        FROM public.nte_invoice_h h
        WHERE TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          AND NULLIF(TRIM(h.slsman), '') IS NOT NULL
        GROUP BY TRIM(h.tenant_id::text), NULLIF(TRIM(h.slsman), '')
      `,
    ]);

    const names = salesmanNameMap(salesmanNameRows);
    const kpis = {
      lines: 0,
      qty: 0,
      dollars: 0,
      orders: 0,
      avgAge: 0,
      zeroPriceLines: 0,
      notOnPoLines: 0,
      notOnPoQty: 0,
      notOnPoDollars: 0,
    };
    const salesmen: Array<{
      code: string;
      salesman: string;
      name: string;
      lines: number;
      qty: number;
      dollars: number;
      orders: number;
      avgAge: number;
      zeroPriceLines: number;
      tenant?: string;
    }> = [];
    const linesByWriter: Array<{
      id: string;
      writer: string;
      name: string;
      lines: number;
      qty: number;
      dollars: number;
      orders: number;
      avgAge: number;
      zeroPriceLines: number;
      tenant?: string;
    }> = [];

    for (let i = 0; i < factRows.length; i++) {
      const row = factRows[i];
      const kind = String(row.kind || "");
      const tag = String(row.tenant_tag || "").trim();
      const code = String(row.code || "").trim() || "Unknown";
      if (kind === "kpi") {
        kpis.lines = num(row.lines);
        kpis.qty = num(row.qty);
        kpis.dollars = num(row.dollars);
        kpis.orders = num(row.orders);
        kpis.avgAge = num(row.avg_age);
        kpis.zeroPriceLines = num(row.zero_price_lines);
        kpis.notOnPoLines = num(row.not_on_po_lines);
        kpis.notOnPoQty = num(row.not_on_po_qty);
        kpis.notOnPoDollars = num(row.not_on_po_dollars);
        continue;
      }
      const item = {
        lines: num(row.lines),
        qty: num(row.qty),
        dollars: num(row.dollars),
        orders: num(row.orders),
        avgAge: num(row.avg_age),
        zeroPriceLines: num(row.zero_price_lines),
      };
      if (kind === "salesman") {
        const rec: (typeof salesmen)[number] = {
          code: code,
          salesman: code,
          name: lookupSalesmanName(names, tag, code),
          ...item,
        };
        if (combined) rec.tenant = tag;
        salesmen.push(rec);
      } else if (kind === "writer") {
        const rec: (typeof linesByWriter)[number] = {
          id: code,
          writer: code,
          name: String(row.name || "").trim(),
          ...item,
        };
        if (combined) rec.tenant = tag;
        linesByWriter.push(rec);
      }
    }

    salesmen.sort(function (a, b) {
      return b.dollars - a.dollars;
    });
    linesByWriter.sort(function (a, b) {
      return b.dollars - a.dollars;
    });

    const salesmanOptions = [];
    const seenSalesman: Record<string, boolean> = {};
    for (let i = 0; i < salesmanCodeRows.length; i++) {
      const tag = String(salesmanCodeRows[i].tenant_tag || "").trim();
      const code = String(salesmanCodeRows[i].slsman || "").trim();
      if (!code || !tag) continue;
      const value = combined ? tag + ":" + code : code;
      const key = value.toLowerCase();
      if (seenSalesman[key]) continue;
      seenSalesman[key] = true;
      salesmanOptions.push({
        value: value,
        label: formatSeasonalSalesmanLabel({
          code: code,
          name: lookupSalesmanName(names, tag, code),
          tenantTag: combined ? tag : "",
        }),
        tenant: combined ? tag : undefined,
      });
    }
    salesmanOptions.sort(function (a, b) {
      if (a.label < b.label) return -1;
      if (a.label > b.label) return 1;
      return 0;
    });

    const payload = withProductExclusions(
      {
        kpis: kpis,
        salesmen: salesmen,
        linesByWriter: linesByWriter,
        writers: presentWriterCatalog(writerRows, combined),
        salesmanOptions: salesmanOptions,
      },
      scoped.productExclusions
    );
    return demoJson(scales ? restateBackorders(payload, scales) : payload);
  } catch (e: unknown) {
    return tenantScopeFailedResponse(e, BACKORDERS_FAILED);
  }
}
