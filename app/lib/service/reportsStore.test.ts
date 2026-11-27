import test from "node:test";
import assert from "node:assert/strict";
import { SERVICE_SETUP_CODE, serviceHttpResponse } from "./db";
import { loadServiceReports } from "./reportsStore";
import { fakeSql, pgErr, pgliteServiceDb, T1, T2 } from "./testHarness";

const NOW = new Date("2026-11-27T18:00:00.000Z");

function settingsRow() {
  return {
    tenant_id: T1,
    labor_rate: 145,
    labor_cost: 52,
    tax_rate: 0.07,
    target_margin: 0.5,
    timezone: "America/New_York",
    updated_at: "2026-11-27T00:00:00.000Z",
  };
}

test("reports fake: repair vs replace ignores drafts, close rate is a 1-decimal percent, tenant is $1", async function () {
  const sql = fakeSql([
    { test: function (q) { return /FROM public.service_settings/.test(q); }, rows: [settingsRow()] },
    {
      test: function (q) { return /service_estimate_lines/.test(q); },
      rows: [
        { mode: "full", status: "presented", sold_option_id: null, option_id: "o1", snap_price: 6000 },
        { mode: "repair", status: "presented", sold_option_id: null, option_id: "o2", snap_price: 1300 },
        { mode: "full", status: "sold", sold_option_id: "o3", option_id: "o3", snap_price: 6852.35 },
        { mode: "repair", status: "sold", sold_option_id: "o4", option_id: "o9", snap_price: 500 },
        { mode: "full", status: "draft", sold_option_id: null, option_id: "o-draft", snap_price: 99999 },
      ],
    },
    {
      test: function (q) { return /FROM public.service_invoices i WHERE/.test(q) && /COUNT/.test(q); },
      rows: [{ n: 2, invoiced: 2600, collected: 500 }],
    },
    {
      test: function (q) { return /GROUP BY e.status/.test(q); },
      rows: [
        { status: "sold", n: 1 },
        { status: "presented", n: 1 },
        { status: "declined", n: 1 },
      ],
    },
    {
      test: function (q) { return /GROUP BY j.technician_id/.test(q); },
      rows: [
        { technician_id: "t1", name: "Alex Ruiz", invoiced: 2100, jobs: 1 },
        { technician_id: null, name: null, invoiced: 500, jobs: 1 },
      ],
    },
  ]);
  const reports = await loadServiceReports(sql, T1, { from: "2026-11-01", to: "2026-11-27", now: NOW });
  assert.equal(reports.from, "2026-11-01");
  assert.equal(reports.to, "2026-11-27");
  assert.deepEqual(reports.repairVsReplace.replacementsQuoted, { lines: 2, value: 12852.35 });
  assert.deepEqual(reports.repairVsReplace.repairsQuoted, { lines: 2, value: 1800 });
  assert.deepEqual(reports.repairVsReplace.replacementsSold, { lines: 1, value: 6852.35 });
  assert.deepEqual(reports.repairVsReplace.repairsSold, { lines: 0, value: 0 });
  assert.equal(reports.revenue.invoiced, 2600);
  assert.equal(reports.revenue.avgTicket, 1300);
  assert.equal(reports.closeRate.sold, 1);
  assert.equal(reports.closeRate.rate, 33.3);
  assert.equal(reports.revenueByTech[1].name, "Unassigned");
  const lineQuery = sql.queries.filter(function (c) {
    return /service_estimate_lines/.test(c.q);
  })[0];
  assert.match(lineQuery.q, /e\.status IN \('presented', 'sold', 'declined'\)/);
  for (let i = 0; i < sql.queries.length; i++) {
    assert.equal(sql.queries[i].p && sql.queries[i].p[0], T1);
  }
});

test("reports missing table → 503", async function () {
  const sql = fakeSql([{ test: function () { return true; }, error: pgErr("42501") }]);
  try {
    await loadServiceReports(sql, T1, { now: NOW });
    assert.fail("expected throw");
  } catch (e) {
    const res = serviceHttpResponse(e, "t");
    assert.equal(res.status, 503);
    assert.equal((await res.json()).code, SERVICE_SETUP_CODE);
  }
});

test("PGlite: reports apply owner-setup.sql and isolate tenants", async function () {
  const { db, sql } = await pgliteServiceDb();
  const c1 = await sql("INSERT INTO public.service_customers (tenant_id, name) VALUES ($1, 'Dana') RETURNING id", [T1]);
  const l1 = await sql(
    "INSERT INTO public.service_locations (tenant_id, customer_id, address) VALUES ($1, $2, '1 Main') RETURNING id",
    [T1, c1[0].id]
  );
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name) VALUES ($1, 'Alex Ruiz') RETURNING id",
    [T1]
  );
  const job = await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, technician_id) VALUES ($1, 1042, $2, $3, $4) RETURNING id",
    [T1, c1[0].id, l1[0].id, tech[0].id]
  );
  const est = await sql(
    "INSERT INTO public.service_estimates (tenant_id, number, job_id, name, status, presented_at, signed_at) " +
      "VALUES ($1, 3101, $2, 'Replace', 'sold', '2026-11-20T15:00:00Z', '2026-11-21T15:00:00Z') RETURNING id",
    [T1, job[0].id]
  );
  const opt = await sql(
    "INSERT INTO public.service_estimate_options (tenant_id, estimate_id, name) VALUES ($1, $2, 'Replace') RETURNING id",
    [T1, est[0].id]
  );
  await sql("UPDATE public.service_estimates SET sold_option_id = $2 WHERE id = $1", [est[0].id, opt[0].id]);
  await sql(
    "INSERT INTO public.service_estimate_lines (tenant_id, option_id, kind, mode, qty, snap_price) " +
      "VALUES ($1, $2, 'assembly', 'full', 1, 6852.35)",
    [T1, opt[0].id]
  );
  const draftEst = await sql(
    "INSERT INTO public.service_estimates (tenant_id, number, job_id, name, status) " +
      "VALUES ($1, 3999, $2, 'Draft replace', 'draft') RETURNING id",
    [T1, job[0].id]
  );
  const draftOpt = await sql(
    "INSERT INTO public.service_estimate_options (tenant_id, estimate_id, name) VALUES ($1, $2, 'Draft') RETURNING id",
    [T1, draftEst[0].id]
  );
  await sql(
    "INSERT INTO public.service_estimate_lines (tenant_id, option_id, kind, mode, qty, snap_price) " +
      "VALUES ($1, $2, 'assembly', 'full', 1, 99999)",
    [T1, draftOpt[0].id]
  );
  await sql(
    "INSERT INTO public.service_invoices (tenant_id, number, customer_id, job_id, status, invoice_date, total, paid_total, tax_rate) " +
      "VALUES ($1, 5518, $2, $3, 'paid', '2026-11-21', 6852.35, 6852.35, 0.07)",
    [T1, c1[0].id, job[0].id]
  );
  const c2 = await sql("INSERT INTO public.service_customers (tenant_id, name) VALUES ($1, 'Other') RETURNING id", [T2]);
  await sql(
    "INSERT INTO public.service_invoices (tenant_id, number, customer_id, status, invoice_date, total, paid_total, tax_rate) " +
      "VALUES ($1, 1, $2, 'paid', '2026-11-21', 50, 50, 0.07)",
    [T2, c2[0].id]
  );

  const reports = await loadServiceReports(sql, T1, { from: "2026-11-01", to: "2026-11-27", now: NOW });
  assert.equal(reports.repairVsReplace.replacementsQuoted.lines, 1);
  assert.equal(reports.repairVsReplace.replacementsSold.lines, 1);
  assert.equal(reports.repairVsReplace.replacementsSold.value, 6852.35);
  assert.equal(reports.revenue.invoiced, 6852.35);
  assert.equal(reports.revenue.invoiceCount, 1);
  assert.equal(reports.closeRate.sold, 1);
  assert.equal(reports.revenueByTech[0].name, "Alex Ruiz");
  assert.equal(reports.revenueByTech[0].invoiced, 6852.35);
  const t2 = await loadServiceReports(sql, T2, { from: "2026-11-01", to: "2026-11-27", now: NOW });
  assert.equal(t2.revenue.invoiced, 50);
  await db.close();
});
