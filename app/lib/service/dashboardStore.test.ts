import test from "node:test";
import assert from "node:assert/strict";
import { SERVICE_SETUP_CODE, SERVICE_SETUP_COPY, serviceHttpResponse } from "./db";
import { loadServiceDashboard } from "./dashboardStore";
import { fakeSql, pgErr, pgliteServiceDb, T1, T2 } from "./testHarness";

const NOW = new Date("2026-11-27T18:00:00.000Z"); // 1:00 PM ET

function settingsRow() {
  return {
    tenant_id: T1,
    labor_rate: 145,
    labor_cost: 52,
    tax_rate: 0.07,
    target_margin: 0.5,
    day_start_hour: 7,
    day_end_hour: 19,
    timezone: "America/New_York",
    updated_at: "2026-11-27T00:00:00.000Z",
  };
}

function dashboardFake(overrides?: { sold?: Record<string, unknown>[]; open?: Record<string, unknown>[] }) {
  return fakeSql([
    { test: function (q) { return /FROM public.service_settings/.test(q); }, rows: [settingsRow()] },
    {
      test: function (q) { return /FROM public.service_jobs j/.test(q) && /GROUP BY j.status/.test(q); },
      rows: [
        { status: "scheduled", n: 2 },
        { status: "done", n: 1 },
      ],
    },
    {
      test: function (q) { return /FROM public.service_jobs j/.test(q) && /status = 'unassigned'/.test(q) && /COUNT/.test(q) && !/JOIN/.test(q); },
      rows: [{ n: 3 }],
    },
    {
      test: function (q) { return /sold_option_id/.test(q) && /e.status = 'sold'/.test(q); },
      rows: overrides && overrides.sold ? overrides.sold : [{ n: 1, total: 6852.35 }],
    },
    {
      test: function (q) { return /e.status IN \('draft', 'presented'\)/.test(q); },
      rows: overrides && overrides.open ? overrides.open : [
        {
          estimate_id: "e1",
          number: 3002,
          job_id: "j1",
          name: "Repair vs replace",
          status: "presented",
          job_number: 1042,
          customer_name: "Dana Whitfield",
          option_id: "o1",
          snap_total: 536.94,
          discount_pct: 0,
        },
        {
          estimate_id: "e1",
          number: 3002,
          job_id: "j1",
          name: "Repair vs replace",
          status: "presented",
          job_number: 1042,
          customer_name: "Dana Whitfield",
          option_id: "o2",
          snap_total: 4291.4,
          discount_pct: 0,
        },
      ],
    },
    {
      test: function (q) { return /status IN \('unpaid', 'partial'\)/.test(q); },
      rows: [{ n: 2, total: 2100 }],
    },
    {
      test: function (q) { return /invoice_date >= \$2::date/.test(q); },
      rows: [{ n: 2, invoiced: 3500, collected: 1400 }],
    },
    {
      test: function (q) { return /ORDER BY j.scheduled_start/.test(q); },
      rows: [
        {
          job_id: "j1",
          number: 1042,
          scheduled_start: "2026-11-27T19:00:00.000Z",
          duration_hours: 2,
          summary: "No cool",
          status: "scheduled",
          technician_id: "t1",
          customer_name: "Dana Whitfield",
          technician_name: "Alex Ruiz",
          technician_initials: "AR",
          technician_hue: 210,
        },
      ],
    },
    {
      test: function (q) { return /CASE j.priority/.test(q); },
      rows: [{ job_id: "j2", number: 1043, summary: "Leak", priority: "High", duration_hours: 1.5, customer_name: "Port Ellis" }],
    },
  ]);
}

test("dashboard fake: KPIs, top-option open total (Math.max), sold-today date params, avg ticket in scoped period", async function () {
  const sql = dashboardFake();
  const dash = await loadServiceDashboard(sql, T1, { date: "2026-11-27", now: NOW });
  assert.equal(dash.date, "2026-11-27");
  assert.equal(dash.timezone, "America/New_York");
  assert.deepEqual(dash.tiles.jobsOnBoard, { count: 3, done: 1, unassigned: 3 });
  assert.equal(dash.tiles.soldToday.total, 6852.35);
  assert.equal(dash.tiles.soldToday.count, 1);
  assert.equal(dash.tiles.openEstimates.count, 1);
  assert.equal(dash.tiles.openEstimates.total, 4291.4);
  assert.equal(dash.waitingEstimates[0].minTotal, 536.94);
  assert.equal(dash.waitingEstimates[0].maxTotal, 4291.4);
  assert.equal(dash.tiles.unpaidInvoices.total, 2100);
  assert.equal(dash.tiles.unpaidInvoices.avgTicket, 1750);
  assert.deepEqual(dash.tiles.revenueMtd, { invoiced: 3500, collected: 1400 });
  assert.equal(dash.schedule[0].customerName, "Dana Whitfield");
  assert.equal(dash.waitingEstimates[0].optionCount, 2);
  assert.equal(dash.needsTech[0].priority, "High");
  const soldQuery = sql.queries.filter(function (c) {
    return /e.status = 'sold'/.test(c.q);
  })[0];
  assert.deepEqual(soldQuery.p, [T1, "2026-11-27", "America/New_York"]);
  assert.match(soldQuery.q, /COALESCE\(e.signed_at, e.updated_at\) AT TIME ZONE \$3/);
  const unpaidQuery = sql.queries.filter(function (c) {
    return /status IN \('unpaid', 'partial'\)/.test(c.q);
  })[0];
  assert.match(unpaidQuery.q, /i\.total - i\.paid_total/);
  for (let i = 0; i < sql.queries.length; i++) {
    assert.equal(sql.queries[i].p && sql.queries[i].p[0], T1);
    assert.doesNotMatch(sql.queries[i].q, /\bnte_/);
  }
});

test("open estimates tile uses live optionTotals for drafts (null snap_total), not the first-by-sort option", async function () {
  const live = fakeSql([
    { test: function (q) { return /FROM public.service_settings/.test(q); }, rows: [settingsRow()] },
    {
      test: function (q) { return /FROM public.service_jobs j/.test(q) && /GROUP BY j.status/.test(q); },
      rows: [],
    },
    {
      test: function (q) { return /FROM public.service_jobs j/.test(q) && /status = 'unassigned'/.test(q) && /COUNT/.test(q) && !/JOIN/.test(q); },
      rows: [{ n: 0 }],
    },
    {
      test: function (q) { return /sold_option_id/.test(q) && /e.status = 'sold'/.test(q); },
      rows: [{ n: 0, total: 0 }],
    },
    {
      test: function (q) { return /e.status IN \('draft', 'presented'\)/.test(q); },
      rows: [
        {
          estimate_id: "e-draft",
          number: 3002,
          job_id: "j1",
          name: "EST-3002",
          status: "draft",
          job_number: 1042,
          customer_name: "Dana Whitfield",
          option_id: "o-cheap",
          snap_total: null,
          discount_pct: 0,
        },
        {
          estimate_id: "e-draft",
          number: 3002,
          job_id: "j1",
          name: "EST-3002",
          status: "draft",
          job_number: 1042,
          customer_name: "Dana Whitfield",
          option_id: "o-top",
          snap_total: null,
          discount_pct: 0,
        },
      ],
    },
    {
      test: function (q) { return /status IN \('unpaid', 'partial'\)/.test(q); },
      rows: [{ n: 0, total: 0 }],
    },
    {
      test: function (q) { return /invoice_date >= \$2::date/.test(q); },
      rows: [{ n: 0, invoiced: 0, collected: 0 }],
    },
    {
      test: function (q) { return /ORDER BY j.scheduled_start/.test(q); },
      rows: [],
    },
    {
      test: function (q) { return /CASE j.priority/.test(q); },
      rows: [],
    },
    {
      test: function (q) { return /FROM public.service_parts/.test(q); },
      rows: [],
    },
    {
      test: function (q) { return /FROM public.service_services/.test(q); },
      rows: [
        { id: "svc-cheap", name: "Diagnostic", sku: "DIAG", cost: 0, price: 536.94, labor_hours: 0 },
        { id: "svc-top", name: "Major repair", sku: "MAJ", cost: 0, price: 4291.4, labor_hours: 0 },
      ],
    },
    {
      test: function (q) { return /FROM public.service_equipment_models/.test(q); },
      rows: [],
    },
    {
      test: function (q) { return /FROM public.service_estimate_lines/.test(q); },
      rows: [
        { id: "l1", option_id: "o-cheap", kind: "service", service_id: "svc-cheap", qty: 1 },
        { id: "l2", option_id: "o-top", kind: "service", service_id: "svc-top", qty: 1 },
      ],
    },
    {
      test: function (q) { return /service_estimate_line_parts/.test(q); },
      rows: [],
    },
  ]);
  const dash = await loadServiceDashboard(live, T1, { date: "2026-11-27", now: NOW });
  assert.equal(dash.tiles.openEstimates.count, 1);
  assert.equal(dash.tiles.openEstimates.total, 4291.4);
  assert.equal(dash.waitingEstimates[0].minTotal, 536.94);
  assert.equal(dash.waitingEstimates[0].maxTotal, 4291.4);
});

test("dashboard rejects a non-ISO date", async function () {
  const sql = fakeSql([{ test: function (q) { return /service_settings/.test(q); }, rows: [settingsRow()] }]);
  await assert.rejects(loadServiceDashboard(sql, T1, { date: "11/27/2026", now: NOW }), /YYYY-MM-DD/);
});

test("dashboard missing table → 503", async function () {
  const sql = fakeSql([{ test: function () { return true; }, error: pgErr("42P01") }]);
  try {
    await loadServiceDashboard(sql, T1, { now: NOW });
    assert.fail("expected throw");
  } catch (e) {
    const res = serviceHttpResponse(e, "t");
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: SERVICE_SETUP_COPY, code: SERVICE_SETUP_CODE });
  }
});

test("PGlite: sold today is really today; T2 invoices stay out of T1 MTD", async function () {
  const { db, sql } = await pgliteServiceDb();
  await sql(
    "INSERT INTO public.service_settings (tenant_id, timezone) VALUES ($1, 'America/New_York')",
    [T1]
  );
  const c1 = await sql("INSERT INTO public.service_customers (tenant_id, name) VALUES ($1, 'Dana') RETURNING id", [T1]);
  const l1 = await sql(
    "INSERT INTO public.service_locations (tenant_id, customer_id, address) VALUES ($1, $2, '1 Main') RETURNING id",
    [T1, c1[0].id]
  );
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, initials) VALUES ($1, 'Alex Ruiz', 'AR') RETURNING id",
    [T1]
  );
  const job = await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, summary, status, technician_id, scheduled_start, duration_hours) " +
      "VALUES ($1, 1042, $2, $3, 'No cool', 'scheduled', $4, '2026-11-27T19:00:00Z', 2) RETURNING id",
    [T1, c1[0].id, l1[0].id, tech[0].id]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, summary, status, duration_hours) " +
      "VALUES ($1, 1043, $2, $3, 'Leak', 'unassigned', 1.5)",
    [T1, c1[0].id, l1[0].id]
  );
  await sql(
    "INSERT INTO public.service_jobs (tenant_id, number, customer_id, location_id, summary, status, scheduled_start) " +
      "VALUES ($1, 1044, $2, $3, 'Done visit', 'done', '2026-11-27T15:00:00Z')",
    [T1, c1[0].id, l1[0].id]
  );
  const estSold = await sql(
    "INSERT INTO public.service_estimates (tenant_id, number, job_id, name, status, signed_at) " +
      "VALUES ($1, 3101, $2, 'Replace', 'sold', '2026-11-27T16:00:00Z') RETURNING id",
    [T1, job[0].id]
  );
  const optSold = await sql(
    "INSERT INTO public.service_estimate_options (tenant_id, estimate_id, name, sort_order, snap_total) " +
      "VALUES ($1, $2, 'Replace', 0, 6852.35) RETURNING id",
    [T1, estSold[0].id]
  );
  await sql("UPDATE public.service_estimates SET sold_option_id = $2 WHERE tenant_id = $1 AND id = $3", [
    T1,
    optSold[0].id,
    estSold[0].id,
  ]);
  const estOld = await sql(
    "INSERT INTO public.service_estimates (tenant_id, number, job_id, name, status, signed_at) " +
      "VALUES ($1, 3100, $2, 'Yesterday', 'sold', '2026-11-26T16:00:00Z') RETURNING id",
    [T1, job[0].id]
  );
  const optOld = await sql(
    "INSERT INTO public.service_estimate_options (tenant_id, estimate_id, name, sort_order, snap_total) " +
      "VALUES ($1, $2, 'Old', 0, 999.99) RETURNING id",
    [T1, estOld[0].id]
  );
  await sql("UPDATE public.service_estimates SET sold_option_id = $2 WHERE tenant_id = $1 AND id = $3", [
    T1,
    optOld[0].id,
    estOld[0].id,
  ]);
  const estOpen = await sql(
    "INSERT INTO public.service_estimates (tenant_id, number, job_id, name, status) " +
      "VALUES ($1, 3102, $2, 'Waiting', 'presented') RETURNING id",
    [T1, job[0].id]
  );
  await sql(
    "INSERT INTO public.service_estimate_options (tenant_id, estimate_id, name, sort_order, snap_total) VALUES ($1, $2, 'Repair', 0, 1323.55)",
    [T1, estOpen[0].id]
  );
  await sql(
    "INSERT INTO public.service_estimate_options (tenant_id, estimate_id, name, sort_order, snap_total) VALUES ($1, $2, 'Major', 1, 4291.40)",
    [T1, estOpen[0].id]
  );
  await sql(
    "INSERT INTO public.service_invoices (tenant_id, number, customer_id, job_id, status, invoice_date, total, paid_total, tax_rate) " +
      "VALUES ($1, 5518, $2, $3, 'unpaid', '2026-11-20', 2100, 0, 0.07)",
    [T1, c1[0].id, job[0].id]
  );
  await sql(
    "INSERT INTO public.service_invoices (tenant_id, number, customer_id, job_id, status, invoice_date, total, paid_total, tax_rate) " +
      "VALUES ($1, 5519, $2, $3, 'paid', '2026-11-05', 500, 500, 0.07)",
    [T1, c1[0].id, job[0].id]
  );
  await sql(
    "INSERT INTO public.service_invoices (tenant_id, number, customer_id, job_id, status, invoice_date, total, paid_total, tax_rate) " +
      "VALUES ($1, 5520, $2, $3, 'partial', '2026-11-22', 1000, 400, 0.07)",
    [T1, c1[0].id, job[0].id]
  );
  await sql(
    "INSERT INTO public.service_invoices (tenant_id, number, customer_id, job_id, status, invoice_date, total, paid_total, tax_rate) " +
      "VALUES ($1, 5400, $2, $3, 'paid', '2026-10-15', 10000, 10000, 0.07)",
    [T1, c1[0].id, job[0].id]
  );
  const c2 = await sql("INSERT INTO public.service_customers (tenant_id, name) VALUES ($1, 'Other') RETURNING id", [T2]);
  await sql(
    "INSERT INTO public.service_invoices (tenant_id, number, customer_id, status, invoice_date, total, paid_total, tax_rate) " +
      "VALUES ($1, 1, $2, 'paid', '2026-11-05', 99999, 99999, 0.07)",
    [T2, c2[0].id]
  );

  const dash = await loadServiceDashboard(sql, T1, { now: NOW });
  assert.equal(dash.date, "2026-11-27");
  assert.equal(dash.tiles.jobsOnBoard.count, 2);
  assert.equal(dash.tiles.jobsOnBoard.done, 1);
  assert.equal(dash.tiles.jobsOnBoard.unassigned, 1);
  assert.equal(dash.tiles.soldToday.count, 1);
  assert.equal(dash.tiles.soldToday.total, 6852.35);
  assert.equal(dash.tiles.openEstimates.count, 1);
  assert.equal(dash.tiles.openEstimates.total, 4291.4);
  assert.equal(dash.tiles.unpaidInvoices.count, 2);
  assert.equal(dash.tiles.unpaidInvoices.total, 2700);
  assert.equal(dash.tiles.unpaidInvoices.avgTicket, 1200);
  assert.equal(dash.tiles.revenueMtd.invoiced, 3600);
  assert.equal(dash.tiles.revenueMtd.collected, 900);
  assert.equal(dash.schedule.length, 2);
  assert.equal(dash.needsTech.length, 1);
  assert.equal(dash.waitingEstimates[0].minTotal, 1323.55);
  assert.equal(dash.waitingEstimates[0].maxTotal, 4291.4);
  await db.close();
});
