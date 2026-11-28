import test from "node:test";
import assert from "node:assert/strict";
import { SERVICE_SETUP_CODE, SERVICE_SETUP_COPY, serviceHttpResponse } from "./db";
import {
  createServiceTechnician,
  deactivateServiceTechnician,
  defaultServiceSettings,
  initialsFromName,
  listServiceTechnicians,
  loadServiceSettings,
  saveServiceSettings,
  updateServiceTechnician,
} from "./settingsStore";
import { fakeSql, hasTenantParam, pgErr, pgliteServiceDb, T1, T2, USER_A, USER_B } from "./testHarness";

test("initialsFromName uses first and last word", function () {
  assert.equal(initialsFromName("Alex Ruiz"), "AR");
  assert.equal(initialsFromName("dana"), "D");
});

test("settings GET returns defaults when no row; queries are tenant-scoped", async function () {
  const sql = fakeSql([
    {
      test: function (q) {
        return /FROM public.service_settings/.test(q);
      },
      rows: [],
    },
  ]);
  const got = await loadServiceSettings(sql, T1, "Acme HVAC");
  assert.equal(got.persisted, false);
  assert.equal(got.settings.companyName, "Acme HVAC");
  assert.equal(got.settings.laborRate, 145);
  assert.equal(got.settings.taxRate, 0.07);
  assert.ok(hasTenantParam(sql.queries[0].p, T1));
  assert.match(sql.queries[0].q, /tenant_id = \$1::uuid/);
});

test("settings PUT upserts a tenant row and rejects a percent-style tax rate", async function () {
  const sql = fakeSql([
    {
      test: function (q) {
        return /FROM public.service_settings/.test(q) && !/INSERT/.test(q);
      },
      rows: [],
    },
  ]);
  await assert.rejects(saveServiceSettings(sql, T1, { taxRate: 7 }, "Acme"), /fraction between 0 and 1/);
  const write = fakeSql([
    {
      test: function (q) {
        return /FROM public.service_settings/.test(q) && !/INSERT/.test(q);
      },
      rows: [],
    },
    {
      test: function (q) {
        return /INSERT INTO public.service_settings/.test(q);
      },
      rows: function (_q, p) {
        return [
          {
            tenant_id: T1,
            company_name: p && p[1],
            labor_rate: p && p[6],
            labor_cost: 52,
            tax_rate: p && p[8],
            target_margin: 0.5,
            finance_apr: 0.0999,
            finance_term_months: 60,
            day_start_hour: 7,
            day_end_hour: 19,
            timezone: "America/New_York",
            updated_at: "2026-11-27T00:00:00.000Z",
          },
        ];
      },
    },
  ]);
  const saved = await saveServiceSettings(write, T1, { companyName: "Acme HVAC", laborRate: 150, taxRate: 0.07 }, "Acme HVAC");
  assert.equal(saved.persisted, true);
  assert.equal(saved.settings.companyName, "Acme HVAC");
  assert.equal(saved.settings.laborRate, 150);
  assert.match(write.queries[1].q, /ON CONFLICT \(tenant_id\) DO UPDATE/);
  assert.equal(write.queries[1].p && write.queries[1].p[0], T1);
});

test("missing settings table becomes 503 service_setup_needed", async function () {
  const sql = fakeSql([{ test: function () { return true; }, error: pgErr("42P01") }]);
  try {
    await loadServiceSettings(sql, T1);
    assert.fail("expected throw");
  } catch (e) {
    const res = serviceHttpResponse(e, "t");
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: SERVICE_SETUP_COPY, code: SERVICE_SETUP_CODE });
  }
});

test("technician create/list/update/soft-delete with a DB fake", async function () {
  const rows: Record<string, unknown>[] = [];
  const sql = fakeSql([
    {
      test: function (q) {
        return /MAX\(sort_order\)/.test(q);
      },
      rows: [{ n: -1 }],
    },
    {
      test: function (q) {
        return /INSERT INTO public.service_technicians/.test(q);
      },
      rows: function (_q, p) {
        const row = {
          id: "33333333-3333-4333-8333-333333333333",
          tenant_id: p && p[0],
          user_id: p && p[1],
          name: p && p[2],
          initials: p && p[3],
          trade: p && p[4],
          service_role: p && p[5],
          color_hue: p && p[6],
          phone: p && p[7],
          email: p && p[8],
          active: p && p[9],
          sort_order: p && p[10],
          created_at: "2026-11-27T00:00:00.000Z",
          updated_at: "2026-11-27T00:00:00.000Z",
          deleted_at: null,
        };
        rows.push(row);
        return [row];
      },
    },
    {
      test: function (q) {
        return /FROM public.service_technicians/.test(q) && /ORDER BY sort_order/.test(q);
      },
      rows: function () {
        return rows.filter(function (r) {
          return !r.deleted_at;
        });
      },
    },
    {
      test: function (q) {
        return /FROM public.service_technicians/.test(q) && /AND id = \$2::uuid/.test(q) && !/UPDATE/.test(q);
      },
      rows: function () {
        return rows.slice(0, 1);
      },
    },
    {
      test: function (q) {
        return /UPDATE public.service_technicians SET user_id/.test(q);
      },
      rows: function () {
        rows[0].trade = "Plumber";
        return [rows[0]];
      },
    },
    {
      test: function (q) {
        return /SET deleted_at = now\(\)/.test(q);
      },
      rows: function () {
        rows[0].deleted_at = "2026-11-27T01:00:00.000Z";
        return [{ id: rows[0].id }];
      },
    },
  ]);
  const created = await createServiceTechnician(sql, T1, { name: "Alex Ruiz", trade: "Lead HVAC" });
  assert.equal(created.initials, "AR");
  assert.equal(created.serviceRole, "technician");
  assert.equal((await listServiceTechnicians(sql, T1)).length, 1);
  const updated = await updateServiceTechnician(sql, T1, created.id, { trade: "Plumber" });
  assert.equal(updated.trade, "Plumber");
  await deactivateServiceTechnician(sql, T1, created.id);
  assert.equal((await listServiceTechnicians(sql, T1)).length, 0);
});

test("technician user_id must belong to the tenant", async function () {
  const sql = fakeSql([{ test: function (q) { return /FROM public.memberships/.test(q); }, rows: [] }]);
  try {
    await createServiceTechnician(sql, T1, { name: "Bo", userId: USER_A });
    assert.fail("expected throw");
  } catch (e) {
    const res = serviceHttpResponse(e, "t");
    assert.equal(res.status, 400);
    assert.match(String((e as Error).message), /not a member/);
  }
});

test("duplicate technician user_id is a 409", async function () {
  const sql = fakeSql([
    { test: function (q) { return /FROM public.memberships/.test(q); }, rows: [{}] },
    { test: function (q) { return /MAX\(sort_order\)/.test(q); }, rows: [{ n: 0 }] },
    { test: function (q) { return /INSERT INTO public.service_technicians/.test(q); }, error: pgErr("23505") },
  ]);
  await assert.rejects(createServiceTechnician(sql, T1, { name: "Bo", userId: USER_A }), /already linked/);
});

test("PGlite: settings upsert and technicians stay tenant-scoped; unique user_id; soft delete", async function () {
  const { db, sql } = await pgliteServiceDb();
  const defaults = defaultServiceSettings(T1, "One");
  assert.equal(defaults.laborRate, 145);
  let loaded = await loadServiceSettings(sql, T1, "One");
  assert.equal(loaded.persisted, false);
  const saved = await saveServiceSettings(sql, T1, { companyName: "One HVAC", laborRate: 160, taxRate: 0.07 }, "One");
  assert.equal(saved.persisted, true);
  assert.equal(saved.settings.laborRate, 160);
  loaded = await loadServiceSettings(sql, T1);
  assert.equal(loaded.settings.companyName, "One HVAC");
  const other = await loadServiceSettings(sql, T2, "Two");
  assert.equal(other.persisted, false);

  await sql("INSERT INTO public.memberships (user_id, tenant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [USER_A, T1]);
  await sql("INSERT INTO public.memberships (user_id, tenant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [USER_A, T2]);
  await sql("INSERT INTO public.memberships (user_id, tenant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [USER_B, T1]);
  const alex = await createServiceTechnician(sql, T1, { name: "Alex Ruiz", userId: USER_A, trade: "Lead HVAC" });
  await createServiceTechnician(sql, T2, { name: "Other Shop Tech", userId: USER_A });
  await assert.rejects(createServiceTechnician(sql, T2, { name: "Outsider", userId: USER_B }), /not a member/);
  assert.equal((await listServiceTechnicians(sql, T1)).length, 1);
  assert.equal((await listServiceTechnicians(sql, T2)).length, 1);
  await assert.rejects(createServiceTechnician(sql, T1, { name: "Bo", userId: USER_A }), /already linked/);
  await createServiceTechnician(sql, T1, { name: "Bo Hale", userId: USER_B });
  assert.equal((await listServiceTechnicians(sql, T1)).length, 2);
  await deactivateServiceTechnician(sql, T1, alex.id);
  const left = await listServiceTechnicians(sql, T1);
  assert.equal(left.length, 1);
  assert.equal(left[0].name, "Bo Hale");
  await db.close();
});
