import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadPaidSlice } from "./arPaidSlice";
import { presentArPaid } from "./arPaidMerge";
import { buildTenantScope } from "./tenant-scope";

const START = "2024-01-01";
const END = "2026-10-19";

function scopeFor(tag: string) {
  return buildTenantScope({
    tenants: [{ id: tag + "-id", tag: tag, name: tag.toUpperCase() }],
    salesmanByTenant: { [tag]: null },
    demo: false,
    mode: "single",
  });
}

const filters = {
  startDate: START,
  endDate: END,
  salesman: null,
  branch: null,
  customer: null,
  discounted: null,
  paidOnTime: null,
  gl: null,
  period: null as string | null,
};

function pgliteSql(db: { query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }> }) {
  return function sql(strings: TemplateStringsArray, ...values: unknown[]) {
    let text = String(strings[0] || "");
    const params: unknown[] = [];
    for (let i = 0; i < values.length; i++) {
      params.push(values[i]);
      text += "$" + params.length + String(strings[i + 1] || "");
    }
    return db.query(text, params).then(function (result) {
      return result.rows;
    });
  };
}

const PAID_DATE_SQL = `
              CASE
                WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL::date
                WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$' THEN to_date(TRIM(p.paid_date), 'MM/DD/YYYY')
                WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
                WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
                WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
                WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
                WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
                ELSE NULL
              END`;

const INV_DATE_SQL = `
              CASE
                WHEN NULLIF(TRIM(p.invoice_date), '') IS NULL THEN NULL::date
                WHEN TRIM(p.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$' THEN to_date(TRIM(p.invoice_date), 'MM/DD/YYYY')
                WHEN TRIM(p.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.invoice_date)::timestamp::date
                WHEN TRIM(p.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
                WHEN TRIM(p.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
                WHEN TRIM(p.invoice_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.invoice_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
                WHEN TRIM(p.invoice_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.invoice_date) from '^[0-9]{8}'), 'YYYYMMDD')
                ELSE NULL
              END`;

const DUE_DATE_SQL = `
              CASE
                WHEN NULLIF(TRIM(h.due_date::text), '') IS NULL THEN NULL::date
                WHEN TRIM(h.due_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$' THEN to_date(TRIM(h.due_date::text), 'MM/DD/YYYY')
                WHEN TRIM(h.due_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.due_date::text)::timestamp::date
                WHEN TRIM(h.due_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.due_date::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
                WHEN TRIM(h.due_date::text) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.due_date::text) from '^[0-9]{8}'), 'YYYYMMDD')
                ELSE NULL
              END`;

async function seed(db: { exec: (sql: string) => Promise<unknown>; query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }> }) {
  const paidTbl = "nte" + "_accounting_invoice_paid";
  const headerTbl = "nte" + "_invoice_h";
  const payTbl = "nte" + "_accounting_payments_ar";
  await db.exec(
    "CREATE SCHEMA IF NOT EXISTS public;" +
      "CREATE TABLE public." +
      paidTbl +
      " (tenant_id text, invoice_num text, amount text, ap_cash text, disc_taken text, adj_taken text, paid_date text, invoice_date text);" +
      "CREATE TABLE public." +
      headerTbl +
      " (tenant_id text, invoice_num text, cust_nm text, cust_num text, slsman text, branch text, due_date text);" +
      "CREATE TABLE public." +
      payTbl +
      ' (tenant_id text, invoice_num text, category text, misc_desc text, adj_gl text, adj_amt text, "date" text, branch text, cust_num text);'
  );

  const paid = [
    ["ws", "A1", "100", "0", "0", "0", "03/15/2026", "03/01/2026", "Acme", "1001", "CT", "DAL", "03/20/2026"],
    ["ws", "A2", "50", "0", "0", "0", "2026-03-15", "2026-03-01", "Acme", "1001", "CT", "DAL", "2026-03-20"],
    ["ws", "A3", "25", "0", "0", "0", "20260315", "20260301", "Acme", "1001", "CT", "DAL", "20260320"],
    ["ws", "A4", "10", "0", "0", "0", "03/15/26", "03/01/26", "Beta", "2002", "H", "DAL", "03/10/26"],
    ["ws", "A5", "5", "0", "2", "0", "03-15-2026", "03-01-2026", "Beta", "2002", "H", "DAL", "03-20-2026"],
    ["ws", "A6", "1", "0", "0", "0", "2026-03-15 12:00:00", "2026-03-01", "Acme", "1001", "CT", "DAL", "2026-03-20"],
    ["ws", "A7", "8", "0", "0", "0", "01/05/24", "01/01/24", "Gamma", "3003", "CT", "DAL", "01/10/24"],
    ["ws", "OLD", "999", "0", "0", "0", "03/15/2023", "03/01/2023", "Old Co", "9009", "CT", "DAL", "03/20/2023"],
    ["ws", "FUT", "888", "0", "0", "0", "01/01/2027", "01/01/2027", "Future Co", "8008", "CT", "DAL", "01/10/2027"],
    ["ws", "D24", "7", "0", "0", "0", "12/24/2023", "12/01/2023", "Old Co", "9009", "CT", "DAL", "12/31/2023"],
  ];
  for (let i = 0; i < paid.length; i++) {
    const r = paid[i];
    await db.query(
      `INSERT INTO public.nte_accounting_invoice_paid
        (tenant_id, invoice_num, amount, ap_cash, disc_taken, adj_taken, paid_date, invoice_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      r.slice(0, 8)
    );
    await db.query(
      `INSERT INTO public.nte_invoice_h
        (tenant_id, invoice_num, cust_nm, cust_num, slsman, branch, due_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [r[0], r[1], r[8], r[9], r[10], r[11], r[12]]
    );
  }
  await db.query(
    `INSERT INTO public.nte_accounting_payments_ar
      (tenant_id, invoice_num, category, misc_desc, adj_gl, adj_amt, "date", branch, cust_num)
     VALUES ('ws','A1','01','','','-12.50','03/15/2026','DAL','1001'),
            ('ws','OLD','01','','','-99.00','03/15/2023','DAL','9009')`
  );
}

async function naivePack(db: { query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }> }) {
  const kpi = await db.query(
    `WITH parsed AS (
       SELECT
         COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.amount), ',', ''), ' ', ''), '')::numeric, 0) as amount,
         COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.disc_taken), ',', ''), ' ', ''), '')::numeric, 0) as disc_taken,
         COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
         COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
         TRIM(p.tenant_id::text) as tenant_tag,
         ${PAID_DATE_SQL} as paid_date,
         ${INV_DATE_SQL} as inv_date,
         ${DUE_DATE_SQL} as due_date
       FROM public.nte_accounting_invoice_paid p
       LEFT JOIN public.nte_invoice_h h ON h.tenant_id = p.tenant_id AND h.invoice_num = p.invoice_num
       WHERE TRIM(p.tenant_id::text) = ANY($1::text[])
     ),
     windowed AS (
       SELECT *,
         CASE WHEN paid_date IS NOT NULL AND due_date IS NOT NULL AND paid_date <= due_date THEN 1 ELSE 0 END as on_time,
         CASE WHEN paid_date IS NOT NULL AND inv_date IS NOT NULL THEN (paid_date - inv_date) ELSE NULL END as days_to_pay
       FROM parsed
       WHERE paid_date BETWEEN $2::date AND $3::date
     )
     SELECT
       COUNT(*)::numeric as invoices,
       COALESCE(SUM(amount), 0) as paid,
       COALESCE(SUM(disc_taken), 0) as discount,
       COALESCE(SUM(on_time), 0) as on_time,
       COALESCE(SUM(days_to_pay) FILTER (WHERE days_to_pay IS NOT NULL), 0) as dpo_sum,
       COUNT(*) FILTER (WHERE days_to_pay IS NOT NULL) as dpo_n
     FROM windowed`,
    [["ws"], START, END]
  );
  const timeline = await db.query(
    `WITH parsed AS (
       SELECT
         COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.disc_taken), ',', ''), ' ', ''), '')::numeric, 0) as disc_taken,
         COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
         TRIM(p.tenant_id::text) as tenant_tag,
         ${PAID_DATE_SQL} as paid_date,
         ${DUE_DATE_SQL} as due_date
       FROM public.nte_accounting_invoice_paid p
       LEFT JOIN public.nte_invoice_h h ON h.tenant_id = p.tenant_id AND h.invoice_num = p.invoice_num
       WHERE TRIM(p.tenant_id::text) = ANY($1::text[])
         AND (${PAID_DATE_SQL}) BETWEEN $2::date AND $3::date
     ),
     computed AS (
       SELECT *, CASE WHEN paid_date IS NOT NULL AND due_date IS NOT NULL AND paid_date <= due_date THEN 1 ELSE 0 END as on_time
       FROM parsed
       WHERE paid_date IS NOT NULL
     ),
     disc_cust AS (
       SELECT tenant_tag, cust_num, CASE WHEN COALESCE(SUM(disc_taken), 0) > 0 THEN 'Discounted Customer' ELSE 'Non-Discounted Customer' END as disc_flag
       FROM computed
       GROUP BY tenant_tag, cust_num
     )
     SELECT TO_CHAR(c.paid_date, 'YYYY-MM') as month, d.disc_flag, COUNT(*)::numeric as invoices, COALESCE(SUM(c.on_time), 0) as on_time
     FROM computed c
     LEFT JOIN disc_cust d ON d.cust_num = c.cust_num AND d.tenant_tag = c.tenant_tag
     GROUP BY 1, 2
     ORDER BY 1, 2`,
    [["ws"], START, END]
  );
  const discounts = await db.query(
    `SELECT TO_CHAR(dt.paid_date, 'YYYY') as period, COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.disc_taken), ',', ''), ' ', ''), '')::numeric, 0)), 0) as discount
     FROM public.nte_accounting_invoice_paid p
     CROSS JOIN LATERAL (SELECT ${PAID_DATE_SQL} as paid_date) dt
     WHERE TRIM(p.tenant_id::text) = ANY($1::text[])
       AND dt.paid_date BETWEEN $2::date AND $3::date
     GROUP BY 1
     ORDER BY 1`,
    [["ws"], START, END]
  );
  const ranked = await db.query(
    `SELECT
       COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
       COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name,
       COUNT(*)::numeric as invoices,
       CASE WHEN COUNT(*) > 0 THEN ROUND((SUM(CASE WHEN dt.paid_date IS NOT NULL AND ${DUE_DATE_SQL} IS NOT NULL AND dt.paid_date <= ${DUE_DATE_SQL} THEN 1 ELSE 0 END)::numeric / COUNT(*)) * 100, 2) ELSE 0 END as pct
     FROM public.nte_accounting_invoice_paid p
     LEFT JOIN public.nte_invoice_h h ON h.tenant_id = p.tenant_id AND h.invoice_num = p.invoice_num
     CROSS JOIN LATERAL (SELECT ${PAID_DATE_SQL} as paid_date) dt
     WHERE TRIM(p.tenant_id::text) = ANY($1::text[])
       AND dt.paid_date BETWEEN $2::date AND $3::date
     GROUP BY 1, 2
     HAVING COUNT(*) >= 3
     ORDER BY pct DESC, invoices DESC`,
    [["ws"], START, END]
  );
  const catalogAll = await db.query(
    `SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
     FROM public.nte_accounting_invoice_paid p
     LEFT JOIN public.nte_invoice_h h ON h.tenant_id = p.tenant_id AND h.invoice_num = p.invoice_num
     WHERE TRIM(p.tenant_id::text) = ANY($1::text[])
     ORDER BY label`,
    [["ws"]]
  );
  const catalogWindow = await db.query(
    `SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
     FROM public.nte_accounting_invoice_paid p
     LEFT JOIN public.nte_invoice_h h ON h.tenant_id = p.tenant_id AND h.invoice_num = p.invoice_num
     CROSS JOIN LATERAL (SELECT ${PAID_DATE_SQL} as paid_date) dt
     WHERE TRIM(p.tenant_id::text) = ANY($1::text[])
       AND dt.paid_date BETWEEN $2::date AND $3::date
     ORDER BY label`,
    [["ws"], START, END]
  );
  const gl = await db.query(
    `SELECT COALESCE(NULLIF(TRIM(pay.category), ''), 'Unknown') as label,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.adj_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as value
     FROM public.nte_accounting_payments_ar pay
     CROSS JOIN LATERAL (
       SELECT CASE
         WHEN NULLIF(TRIM(pay."date"), '') IS NULL THEN NULL::date
         WHEN TRIM(pay."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$' THEN to_date(TRIM(pay."date"), 'MM/DD/YYYY')
         WHEN TRIM(pay."date") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay."date")::timestamp::date
         WHEN TRIM(pay."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
         ELSE NULL
       END as pay_date
     ) dt
     WHERE TRIM(pay.tenant_id::text) = ANY($1::text[])
       AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.adj_amt), ',', ''), ' ', ''), '')::numeric, 0) <> 0
       AND dt.pay_date BETWEEN $2::date AND $3::date
     GROUP BY 1`,
    [["ws"], START, END]
  );
  return {
    kpis: kpi.rows[0],
    timeline: timeline.rows,
    discounts: discounts.rows,
    ranked: ranked.rows,
    catalogAll: catalogAll.rows.map(function (row) {
      return String(row.label);
    }),
    catalogWindow: catalogWindow.rows.map(function (row) {
      return String(row.label);
    }),
    gl: gl.rows,
  };
}

test("optimized AR paid slice matches parse-then-BETWEEN totals for the same window", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await seed(db);
    const got = await loadPaidSlice(scopeFor("ws"), filters, pgliteSql(db));
    const naive = await naivePack(db);

    assert.equal(Number(got.kpis.invoices), Number(naive.kpis.invoices));
    assert.equal(Number(got.kpis.paid), Number(naive.kpis.paid));
    assert.equal(Number(got.kpis.discount), Number(naive.kpis.discount));
    assert.equal(Number(got.kpis.onTime), Number(naive.kpis.on_time));
    assert.equal(Number(got.kpis.dpoSum), Number(naive.kpis.dpo_sum));
    assert.equal(Number(got.kpis.dpoN), Number(naive.kpis.dpo_n));
    assert.equal(Number(got.kpis.paid), 199);
    assert.equal(Number(got.kpis.invoices), 7);
    assert.notEqual(Number(got.kpis.paid), 199 + 999);

    assert.equal(got.timeline.length, naive.timeline.length);
    for (let i = 0; i < naive.timeline.length; i++) {
      const row = got.timeline.filter(function (item) {
        return item.month === String(naive.timeline[i].month) && item.disc_flag === String(naive.timeline[i].disc_flag);
      })[0];
      assert.ok(row, "missing timeline " + naive.timeline[i].month + " " + naive.timeline[i].disc_flag);
      assert.equal(Number(row.invoices), Number(naive.timeline[i].invoices));
      assert.equal(Number(row.on_time), Number(naive.timeline[i].on_time));
    }

    assert.equal(got.discounts.length, naive.discounts.length);
    for (let i = 0; i < naive.discounts.length; i++) {
      assert.equal(got.discounts[i].period, String(naive.discounts[i].period));
      assert.equal(Number(got.discounts[i].value), Number(naive.discounts[i].discount));
    }

    assert.equal(got.ranked.length, naive.ranked.length);
    const byCust: Record<string, (typeof got.ranked)[0]> = {};
    for (let i = 0; i < got.ranked.length; i++) byCust[got.ranked[i].cust] = got.ranked[i];
    for (let i = 0; i < naive.ranked.length; i++) {
      const row = byCust[String(naive.ranked[i].cust)];
      assert.ok(row, "missing ranked " + naive.ranked[i].cust);
      assert.equal(Number(row.invoices), Number(naive.ranked[i].invoices));
      assert.equal(Number(row.pct), Number(naive.ranked[i].pct));
    }

    assert.deepEqual(got.customers.slice().sort(), naive.catalogWindow.slice().sort());
    assert.ok(naive.catalogAll.indexOf("Old Co") >= 0);
    assert.equal(got.customers.indexOf("Old Co"), -1);
    assert.equal(got.customers.indexOf("Future Co"), -1);
    assert.ok(got.customers.indexOf("Acme") >= 0);

    assert.equal(got.adjustments.length, naive.gl.length);
    assert.equal(got.adjustments[0].label, "01");
    assert.equal(Number(got.adjustments[0].value), Number(naive.gl[0].value));
    assert.equal(Number(got.adjustments[0].value), -12.5);

    const json = presentArPaid(got, false);
    assert.equal(json.kpis.invoices, 7);
    assert.equal(json.kpis.paid, 199);
    assert.equal(json.kpis.discount, 2);
    assert.equal(json.adjustments[0].value, 12.5);
  } finally {
    await db.close();
  }
});

test("AR paid slice SQL never DDL's NTE tables and keeps Last 3 years as the default window", function () {
  const src = readFileSync("app/lib/arPaidSlice.ts", "utf8");
  const route = readFileSync("app/api/ar/paid/route.ts", "utf8");
  assert.equal(/ALTER\s+TABLE/i.test(src + route), false);
  assert.equal(/CREATE\s+INDEX/i.test(src + route), false);
  assert.match(src, /textDateWindowLikeSets/);
  assert.match(route, /loadPaidSliceCached/);
  assert.match(readFileSync("app/lib/arPaidLoad.test.ts", "utf8"), /Last 3 years still maps to the YoY window/);
});
