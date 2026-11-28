import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  attachViewCostMarginFlags,
  loadViewCostMarginMap,
  parseViewCostMarginMap,
  resolveViewCostMargin,
  setViewCostMarginOverride,
  stripCostMargin,
  VIEW_COST_MARGIN_ENTITY,
  VIEW_COST_MARGIN_FILENAME,
  VIEW_COST_MARGIN_STATUS,
  viewCostMarginRoleDefault,
} from "./costMarginAccess";
import { assertNoCostKeys } from "./costMarginAssert";
import { pgliteServiceDb, T1, T2 } from "./testHarness";
import type { ServiceRole } from "./types";

test("role defaults: technician OFF, office/admin/advisor/dispatcher ON", function () {
  const roles: ServiceRole[] = ["technician", "advisor", "dispatcher", "office", "manager"];
  assert.equal(viewCostMarginRoleDefault("technician"), false);
  assert.equal(viewCostMarginRoleDefault("advisor"), true);
  assert.equal(viewCostMarginRoleDefault("dispatcher"), true);
  assert.equal(viewCostMarginRoleDefault("office"), true);
  assert.equal(viewCostMarginRoleDefault("manager"), true);
  assert.equal(roles.length, 5);
});

test("absent/unset map values resolve to the role default", function () {
  assert.equal(resolveViewCostMargin("technician", "tech-1", {}), false);
  assert.equal(resolveViewCostMargin("office", "tech-1", {}), true);
  assert.equal(resolveViewCostMargin("manager", null, {}), true);
  assert.equal(resolveViewCostMargin("technician", "tech-1", { "tech-1": true }), true);
  assert.equal(resolveViewCostMargin("office", "tech-1", { "tech-1": false }), false);
  assert.equal(resolveViewCostMargin("technician", "tech-1", { "other": true }), false);
});

test("stripCostMargin deletes cost/margin keys instead of nulling them", function () {
  const stripped = stripCostMargin({
    price: 10,
    cost: 4,
    margin: 0.6,
    laborCost: 52,
    targetMargin: 0.5,
    snapCost: 3,
    snapMaterials: 8,
    materials: 9,
    profit: 6,
    nested: { cost: 1, price: 2, unitCost: 9, materials: 3 },
    lines: [{ cost: 1, amount: 8, price: { price: 12, cost: 4, materials: 7 } }],
  }) as Record<string, unknown>;
  assert.equal(stripped.price, 10);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "cost"), false);
  assert.equal(stripped.cost, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "margin"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "laborCost"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "targetMargin"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "snapCost"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "snapMaterials"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "materials"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "profit"), false);
  const nested = stripped.nested as Record<string, unknown>;
  assert.equal(nested.price, 2);
  assert.equal(Object.prototype.hasOwnProperty.call(nested, "cost"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(nested, "unitCost"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(nested, "materials"), false);
  const line = (stripped.lines as Record<string, unknown>[])[0];
  assert.equal(line.amount, 8);
  assert.equal(Object.prototype.hasOwnProperty.call(line, "cost"), false);
  const nestedPrice = line.price as Record<string, unknown>;
  assert.equal(nestedPrice.price, 12);
  assert.equal(Object.prototype.hasOwnProperty.call(nestedPrice, "cost"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(nestedPrice, "materials"), false);
  assertNoCostKeys(stripped);
});

test("parseViewCostMarginMap ignores non-boolean values", function () {
  assert.deepEqual(parseViewCostMarginMap({ viewCostMargin: { a: true, b: false, c: null, d: "yes" } }), {
    a: true,
    b: false,
  });
  assert.deepEqual(parseViewCostMarginMap("not-json"), {});
  assert.deepEqual(parseViewCostMarginMap([]), {});
});

test("PGlite: override write is tenant_id scoped and listImportBatches would hide preview", async function () {
  const { db, sql } = await pgliteServiceDb();
  const techA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const techB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await setViewCostMarginOverride(sql, T1, techA, true, "mike");
  await setViewCostMarginOverride(sql, T2, techB, false, "other");
  const map1 = await loadViewCostMarginMap(sql, T1);
  const map2 = await loadViewCostMarginMap(sql, T2);
  assert.deepEqual(map1, { [techA]: true });
  assert.deepEqual(map2, { [techB]: false });
  assert.equal(Object.prototype.hasOwnProperty.call(map1, techB), false);

  const rows = await sql(
    "SELECT id, entity, filename, status, tenant_id FROM public.service_import_batches WHERE entity = $1::text",
    [VIEW_COST_MARGIN_ENTITY]
  );
  assert.equal(rows.length, 2);
  for (let i = 0; i < rows.length; i++) {
    assert.equal(rows[i].filename, VIEW_COST_MARGIN_FILENAME);
    assert.equal(rows[i].status, VIEW_COST_MARGIN_STATUS);
  }
  const listed = await sql(
    "SELECT id FROM public.service_import_batches WHERE tenant_id = $1::uuid AND status IN ('committed', 'failed')",
    [T1]
  );
  assert.equal(listed.length, 0);

  let t1Id: string | null = null;
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i].tenant_id) === T1) t1Id = String(rows[i].id);
  }
  assert.ok(t1Id);
  const t1Update = await sql(
    "UPDATE public.service_import_batches SET errors = $3::jsonb WHERE tenant_id = $1::uuid AND id = $2::uuid RETURNING id",
    [T2, t1Id, JSON.stringify({ viewCostMargin: {} })]
  );
  assert.equal(t1Update.length, 0);
  await db.close();
});

test("PGlite: attachViewCostMarginFlags uses role default then override", async function () {
  const { sql, db } = await pgliteServiceDb();
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, active) VALUES ($1::uuid, 'Alex', 'technician', true) RETURNING id, tenant_id, user_id, name, initials, trade, service_role, color_hue, phone, email, active, sort_order, external_ref, created_at, updated_at, deleted_at",
    [T1]
  );
  const office = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, active) VALUES ($1::uuid, 'Pat', 'office', true) RETURNING id, tenant_id, user_id, name, initials, trade, service_role, color_hue, phone, email, active, sort_order, external_ref, created_at, updated_at, deleted_at",
    [T1]
  );
  const { mapTechnicianRow } = await import("./settingsStore");
  const techs = [mapTechnicianRow(tech[0]), mapTechnicianRow(office[0])];
  let flagged = await attachViewCostMarginFlags(sql, T1, techs);
  assert.equal(flagged[0].viewCostMargin, false);
  assert.equal(flagged[1].viewCostMargin, true);
  await setViewCostMarginOverride(sql, T1, flagged[0].id, true, "mike");
  await setViewCostMarginOverride(sql, T1, flagged[1].id, false, "mike");
  flagged = await attachViewCostMarginFlags(sql, T1, techs);
  assert.equal(flagged[0].viewCostMargin, true);
  assert.equal(flagged[1].viewCostMargin, false);
  await db.close();
});

test("wrappers call serviceJsonPayload (gates live in routeHandler, b/api, and _d)", function () {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
  function read(rel: string) {
    return readFileSync(join(root, rel), "utf8");
  }
  assert.match(read("app/lib/service/routeHandler.ts"), /return demoJson\(await serviceJsonPayload\(auth, body, sql\)\)/);
  assert.match(read("app/lib/service/b/api.ts"), /return demoJson\(await serviceJsonPayload\(scoped, await fn\(scoped\)\)\)/);
  assert.match(
    read("app/lib/service/b/api.ts"),
    /return demoJson\(await serviceJsonPayload\(scoped, await fn\(\{ \.\.\.scoped, request: request \}\)\)\)/
  );
  assert.match(read("app/api/service/_d.ts"), /return demoJson\(await serviceJsonPayload\(scoped, data, getSql\(\)\)\)/);
  assert.match(
    read("app/api/service/estimates/[id]/route.ts"),
    /view"\) === "present" \? servicePresentPayload\(data\) : data/
  );
  assert.match(
    read("app/api/service/estimates/[id]/present/route.ts"),
    /return servicePresentPayload\(\{ estimate: estimate \}\)/
  );
  assert.match(read("app/lib/service/dPresent.ts"), /\?view=present/);
  assert.doesNotMatch(read("app/lib/service/owner-setup.sql"), /view_cost_margin|user_permissions/);
});
