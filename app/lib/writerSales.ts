// @ts-nocheck
// Writer initials are ord_entby. Salesman initials are slsman.
// The writer is the salesman when those codes match, ignoring case and blanks.
import { uniqueSorted } from "./returnsQuery";
import { nteScopeFrag, nteTenantFrag } from "./scope-sql";
import { roundMoney, scaleMoney } from "./whatIf/apply";

export const WRITER_SALES_RULE =
  "The writer is the order-entry initials (ord_entby). The salesman is the salesman initials (slsman). They are the same person when those codes match. Otherwise a generic writer entered the order. A salesman code that never shows up as a writer is a house, branch, or number, not a person skipping their own orders. Dollars are invoice merchandise. Sidebar year, month, branch, product line, and price group apply.";

const TOP_CUSTOMERS = 25;
const CATALOG_MAX = 2000;

function num(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value == null || value === "") return 0;
  const parsed = Number(String(value).replace(/[, ]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value, fallback) {
  const trimmed = String(value == null ? "" : value).trim();
  return trimmed || fallback;
}

export function sameInitials(writerInitials, salesmanInitials) {
  const writer = text(writerInitials, "").toUpperCase();
  const salesman = text(salesmanInitials, "").toUpperCase();
  return writer.length > 0 && writer === salesman;
}

export function entryStatus(selfOrders, orders) {
  const total = num(orders);
  const self = num(selfOrders);
  if (!(total > 0)) return "none";
  if (!(self > 0)) return "enters-none";
  if (self >= total) return "enters-all";
  return "partial";
}

export function careFor(selfSales, otherSales, selfOrders, otherOrders) {
  const selfAbs = Math.abs(num(selfSales));
  const otherAbs = Math.abs(num(otherSales));
  const selfCount = num(selfOrders);
  const otherCount = num(otherOrders);
  if (selfAbs > otherAbs) return "salesman";
  if (otherAbs > selfAbs) return "writer";
  if (selfCount > otherCount) return "salesman";
  if (otherCount > selfCount) return "writer";
  if (selfAbs > 0 || selfCount > 0) return "split";
  return "none";
}

export const ENTRY_STATUS_LABEL = {
  "enters-all": "Enters all",
  "enters-none": "Enters none",
  partial: "Partial",
  none: "",
};

export function labelInitials(label) {
  const match = String(label == null ? "" : label).match(/\(([^)]+)\)\s*$/);
  if (!match) return "";
  const code = match[1].trim().toUpperCase();
  if (!code || code === "-") return "";
  return code;
}

export const CARE_LABEL = {
  salesman: "Salesman",
  writer: "Generic writer",
  split: "Split",
  none: "—",
};

function moneyPair(sales, selfSales, factor) {
  const scaledSales = scaleMoney(sales, factor);
  const scaledSelf = scaleMoney(selfSales, factor);
  return {
    sales: scaledSales,
    selfSales: scaledSelf,
    otherSales: roundMoney(scaledSales - scaledSelf),
  };
}

function personRow(row, nameKey, factor) {
  const orders = num(row.orders);
  const selfOrders = num(row.self_orders);
  const dollars = moneyPair(num(row.sales), num(row.self_sales), factor);
  return {
    initials: text(row.initials, "—"),
    name: text(row[nameKey], "Unknown"),
    orders: orders,
    selfOrders: selfOrders,
    otherOrders: orders - selfOrders,
    sales: dollars.sales,
    selfSales: dollars.selfSales,
    otherSales: dollars.otherSales,
    selfPct: orders ? selfOrders / orders : null,
    status: entryStatus(selfOrders, orders),
  };
}

export function shapeWriterReport(raw, scales) {
  const factor = scales && scales.window ? Number(scales.window.salesFactor) || 0 : 1;
  const writers = (raw.writers || []).map(function (row) {
    const shaped = personRow(row, "writer", factor);
    return Object.assign({}, shaped, { writerLabel: text(row.writer_label, shaped.name) });
  });
  const writerCodes = {};
  const writerLabels = raw.writerOptions || [];
  for (let i = 0; i < writerLabels.length; i++) {
    const code = labelInitials(writerLabels[i]);
    if (code) writerCodes[code] = true;
  }
  for (let i = 0; i < writers.length; i++) {
    const code = text(writers[i].initials, "").toUpperCase();
    if (code && code !== "-") writerCodes[code] = true;
  }
  const salesmen = (raw.salesmen || []).map(function (row) {
    const shaped = personRow(row, "salesman", factor);
    const code = text(shaped.initials, "").toUpperCase();
    return Object.assign({}, shaped, { person: !!writerCodes[code] });
  });
  salesmen.sort(function (a, b) {
    function rank(row) {
      if (!row.person) return 3;
      if (row.status === "enters-none") return 0;
      if (row.status === "partial") return 1;
      return 2;
    }
    return rank(a) - rank(b) || Math.abs(b.otherSales) - Math.abs(a.otherSales) || b.sales - a.sales;
  });

  let orders = 0;
  let selfOrders = 0;
  let sales = 0;
  let selfSales = 0;
  for (let i = 0; i < (raw.writers || []).length; i++) {
    orders += num(raw.writers[i].orders);
    selfOrders += num(raw.writers[i].self_orders);
    sales += num(raw.writers[i].sales);
    selfSales += num(raw.writers[i].self_sales);
  }
  const totals = moneyPair(sales, selfSales, factor);
  const entersAll = [];
  const entersNone = [];
  let partialCount = 0;
  let genericCount = 0;
  for (let i = 0; i < salesmen.length; i++) {
    const row = salesmen[i];
    if (!row.person) {
      genericCount += 1;
      continue;
    }
    if (row.status === "enters-all") entersAll.push(row);
    else if (row.status === "enters-none") entersNone.push(row);
    else if (row.status === "partial") partialCount += 1;
  }
  entersAll.sort(function (a, b) {
    return b.sales - a.sales;
  });

  const customers = (raw.customers || []).map(function (row) {
    const orderCount = num(row.orders);
    const selfCount = num(row.self_orders);
    const dollars = moneyPair(num(row.sales), num(row.self_sales), factor);
    const care = careFor(dollars.selfSales, dollars.otherSales, selfCount, orderCount - selfCount);
    return {
      customer: text(row.customer, "Unknown"),
      custNum: text(row.cust_num, ""),
      orders: orderCount,
      selfOrders: selfCount,
      otherOrders: orderCount - selfCount,
      sales: dollars.sales,
      selfSales: dollars.selfSales,
      otherSales: dollars.otherSales,
      care: care,
      careLabel: CARE_LABEL[care] || CARE_LABEL.none,
    };
  });

  const care = {
    salesman: { customers: 0, orders: 0, sales: 0 },
    writer: { customers: 0, orders: 0, sales: 0 },
    split: { customers: 0, orders: 0, sales: 0 },
  };
  const careRows = raw.care || [];
  for (let i = 0; i < careRows.length; i++) {
    const key = text(careRows[i].care, "none");
    if (!care[key]) continue;
    care[key] = {
      customers: num(careRows[i].customers),
      orders: num(careRows[i].orders),
      sales: scaleMoney(num(careRows[i].sales), factor),
    };
  }

  return {
    ruleNote: WRITER_SALES_RULE,
    window: raw.window || {},
    kpis: {
      orders: orders,
      selfOrders: selfOrders,
      otherOrders: orders - selfOrders,
      sales: totals.sales,
      selfSales: totals.selfSales,
      otherSales: totals.otherSales,
      selfPct: totals.sales ? totals.selfSales / totals.sales : null,
      otherPct: totals.sales ? totals.otherSales / totals.sales : null,
      entersAllCount: entersAll.length,
      entersNoneCount: entersNone.length,
      partialCount: partialCount,
      genericCount: genericCount,
    },
    writers: writers,
    salesmen: salesmen,
    entersAll: entersAll,
    entersNone: entersNone,
    customers: customers,
    care: care,
    catalogs: {
      writers: uniqueSorted(raw.writerOptions || []),
      salesmen: uniqueSorted(raw.salesmanOptions || []),
    },
  };
}

const WRITER_LABEL_SQL =
  "COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') || ' (' || COALESCE(NULLIF(TRIM(h.ord_entby), ''), '-') || ')'";

function headerFilters(q, usePeople) {
  return {
    __sqlFrag: true,
    text:
      "($1::date IS NULL OR h.inv_date::date BETWEEN $1::date AND $2::date)" +
      " AND ($3::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($3::text, ',')) AS x))" +
      " AND ($4::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = $4)" +
      " AND ($5::text IS NULL OR LOWER(" +
      WRITER_LABEL_SQL +
      ") = LOWER($5))",
    values: [q.startDate, q.endDate, usePeople ? q.salesman : null, q.branch, usePeople ? q.writer : null],
  };
}

function dimFrag(q, scope) {
  const tenant = nteTenantFrag("ddim", scope);
  // Keep tenant_id = ANY in this SQL literal. F2 extracts the EXISTS string;
  // concatenating tenant.text hid the helper and failed the guard.
  const text =
    "(($1::text IS NULL AND $2::text IS NULL) OR EXISTS (" +
    "SELECT 1 FROM public.nte_invoice_d ddim " +
    "WHERE ddim.\"INVOICE#\" = h.invoice_num " +
    "AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text) " +
    "AND TRIM(ddim.\"PROD\") IS DISTINCT FROM 'SP' " +
    "AND TRIM(ddim.tenant_id::text) = ANY($3::text[]) " +
    "AND ($1::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim.\"PROD.LINE\"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($1::text, ',')) AS x))" +
    " AND ($2::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim.\"PRICE.GROUP\"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($2::text, ',')) AS x))" +
    "))";
  return { __sqlFrag: true, text: text, values: [q.productLine, q.priceGroup].concat(tenant.values) };
}

export async function loadWriterSales(q) {
  const sql = q.sql;
  const scope = q.scope;
  const people = headerFilters(q, true);
  const catalog = headerFilters(q, false);
  const dims = dimFrag(q, scope);
  const catalogDims = dimFrag(q, scope);

  const [writers, salesmen, customers, care, writerOptions, salesmanOptions] = await Promise.all([
    sql`
      SELECT
        COALESCE(NULLIF(UPPER(TRIM(h.ord_entby)), ''), 'UNKNOWN') as initials_key,
        MODE() WITHIN GROUP (ORDER BY COALESCE(NULLIF(TRIM(h.ord_entby), ''), '-')) as initials,
        MODE() WITHIN GROUP (ORDER BY COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown')) as writer,
        MODE() WITHIN GROUP (ORDER BY COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') || ' (' || COALESCE(NULLIF(TRIM(h.ord_entby), ''), '-') || ')') as writer_label,
        COUNT(*)::numeric as orders,
        COUNT(*) FILTER (WHERE (UPPER(TRIM(COALESCE(h.ord_entby, ''))) = UPPER(TRIM(COALESCE(h.slsman, ''))) AND NULLIF(TRIM(h.ord_entby), '') IS NOT NULL))::numeric as self_orders,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0)) FILTER (WHERE (UPPER(TRIM(COALESCE(h.ord_entby, ''))) = UPPER(TRIM(COALESCE(h.slsman, ''))) AND NULLIF(TRIM(h.ord_entby), '') IS NOT NULL)), 0) as self_sales
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND ${people}
        AND ${dims}
      GROUP BY 1
      ORDER BY ABS(COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0)) DESC
    `,
    sql`
      SELECT
        COALESCE(NULLIF(UPPER(TRIM(h.slsman)), ''), 'UNKNOWN') as initials_key,
        MODE() WITHIN GROUP (ORDER BY COALESCE(NULLIF(TRIM(h.slsman), ''), '-')) as initials,
        MODE() WITHIN GROUP (ORDER BY COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) as salesman,
        COUNT(*)::numeric as orders,
        COUNT(*) FILTER (WHERE (UPPER(TRIM(COALESCE(h.ord_entby, ''))) = UPPER(TRIM(COALESCE(h.slsman, ''))) AND NULLIF(TRIM(h.ord_entby), '') IS NOT NULL))::numeric as self_orders,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0)) FILTER (WHERE (UPPER(TRIM(COALESCE(h.ord_entby, ''))) = UPPER(TRIM(COALESCE(h.slsman, ''))) AND NULLIF(TRIM(h.ord_entby), '') IS NOT NULL)), 0) as self_sales
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND ${people}
        AND ${dims}
      GROUP BY 1
    `,
    sql`
      WITH scoped AS (
        SELECT
          COALESCE(NULLIF(TRIM(h.cust_num), ''), NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.invoice_num), ''), 'Unknown') as cust_key,
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_nm,
          NULLIF(TRIM(h.cust_num), '') as cust_num,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
          CASE WHEN (UPPER(TRIM(COALESCE(h.ord_entby, ''))) = UPPER(TRIM(COALESCE(h.slsman, ''))) AND NULLIF(TRIM(h.ord_entby), '') IS NOT NULL) THEN 1 ELSE 0 END as is_self
        FROM public.nte_invoice_h h
        WHERE 1=1
          AND ${nteScopeFrag("h", scope)}
          AND ${people}
          AND ${dims}
      )
      SELECT
        MODE() WITHIN GROUP (ORDER BY cust_nm) as customer,
        MODE() WITHIN GROUP (ORDER BY cust_num) as cust_num,
        COUNT(*)::numeric as orders,
        COUNT(*) FILTER (WHERE is_self = 1)::numeric as self_orders,
        COALESCE(SUM(sales), 0) as sales,
        COALESCE(SUM(sales) FILTER (WHERE is_self = 1), 0) as self_sales
      FROM scoped
      GROUP BY cust_key
      ORDER BY ABS(COALESCE(SUM(sales), 0)) DESC
      LIMIT ${TOP_CUSTOMERS}
    `,
    sql`
      WITH scoped AS (
        SELECT
          COALESCE(NULLIF(TRIM(h.cust_num), ''), NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.invoice_num), ''), 'Unknown') as cust_key,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
          CASE WHEN (UPPER(TRIM(COALESCE(h.ord_entby, ''))) = UPPER(TRIM(COALESCE(h.slsman, ''))) AND NULLIF(TRIM(h.ord_entby), '') IS NOT NULL) THEN 1 ELSE 0 END as is_self
        FROM public.nte_invoice_h h
        WHERE 1=1
          AND ${nteScopeFrag("h", scope)}
          AND ${people}
          AND ${dims}
      ),
      by_cust AS (
        SELECT
          COUNT(*)::numeric as orders,
          COUNT(*) FILTER (WHERE is_self = 1)::numeric as self_orders,
          COALESCE(SUM(sales), 0) as sales,
          COALESCE(SUM(sales) FILTER (WHERE is_self = 1), 0) as self_sales
        FROM scoped
        GROUP BY cust_key
      )
      SELECT
        CASE
          WHEN ABS(self_sales) > ABS(sales - self_sales) THEN 'salesman'
          WHEN ABS(sales - self_sales) > ABS(self_sales) THEN 'writer'
          WHEN self_orders > (orders - self_orders) THEN 'salesman'
          WHEN (orders - self_orders) > self_orders THEN 'writer'
          WHEN ABS(self_sales) > 0 OR self_orders > 0 THEN 'split'
          ELSE 'none'
        END as care,
        COUNT(*)::numeric as customers,
        COALESCE(SUM(orders), 0) as orders,
        COALESCE(SUM(sales), 0) as sales
      FROM by_cust
      GROUP BY 1
    `,
    sql`
      SELECT DISTINCT
        COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown')
        || ' (' || COALESCE(NULLIF(TRIM(h.ord_entby), ''), '-') || ')' as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND ${catalog}
        AND ${catalogDims}
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
    sql`
      SELECT DISTINCT
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')
        || ' (' || COALESCE(NULLIF(TRIM(h.slsman), ''), '-') || ')' as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND ${catalog}
        AND ${catalogDims}
      ORDER BY 1
      LIMIT ${CATALOG_MAX}
    `,
  ]);

  return {
    window: { startDate: q.startDate || "", endDate: q.endDate || "" },
    writers: writers,
    salesmen: salesmen,
    customers: customers,
    care: care,
    writerOptions: writerOptions.map(function (row) {
      return text(row.label, "");
    }),
    salesmanOptions: salesmanOptions.map(function (row) {
      return text(row.label, "");
    }),
  };
}
