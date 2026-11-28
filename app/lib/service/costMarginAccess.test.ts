import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  actorCanToggleCostMargin,
  actorCanViewCostMargin,
  attachViewCostMarginFlags,
  isCostMarginStripKey,
  loadViewCostMarginMap,
  parseViewCostMarginMap,
  resolveViewCostMargin,
  setViewCostMarginOverride,
  STRIP_KEYS,
  stripCostMargin,
  VIEW_COST_MARGIN_ENTITY,
  VIEW_COST_MARGIN_FILENAME,
  VIEW_COST_MARGIN_STATUS,
  viewCostMarginRoleDefault,
  viewCostMarginWriteError,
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

test("stripCostMargin matches STRIP_KEYS case-insensitively and *_cents cost variants", function () {
  assert.equal(isCostMarginStripKey("Cost"), true);
  assert.equal(isCostMarginStripKey("COST"), true);
  assert.equal(isCostMarginStripKey("MarkupPct"), true);
  assert.equal(isCostMarginStripKey("cost_cents"), true);
  assert.equal(isCostMarginStripKey("unit_cost_cents"), true);
  assert.equal(isCostMarginStripKey("price"), false);
  assert.equal(STRIP_KEYS.cost, true);
  const stripped = stripCostMargin({
    price: 10,
    Cost: 1,
    COST: 2,
    MarkupPct: 0.2,
    markup: 0.15,
    cost_cents: 400,
    unitCostCents: 90,
    labor_cost_cents: 5200,
  }) as Record<string, unknown>;
  assert.equal(stripped.price, 10);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "Cost"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "COST"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "MarkupPct"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "markup"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "cost_cents"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "unitCostCents"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped, "labor_cost_cents"), false);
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
  assert.equal(flagged[0].viewCostMarginExplicit, false);
  assert.equal(flagged[1].viewCostMarginExplicit, false);
  await setViewCostMarginOverride(sql, T1, flagged[0].id, true, "mike");
  await setViewCostMarginOverride(sql, T1, flagged[1].id, false, "mike");
  flagged = await attachViewCostMarginFlags(sql, T1, techs);
  assert.equal(flagged[0].viewCostMargin, true);
  assert.equal(flagged[1].viewCostMargin, false);
  assert.equal(flagged[0].viewCostMarginExplicit, true);
  assert.equal(flagged[1].viewCostMarginExplicit, true);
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
  const access = read("app/lib/service/costMarginAccess.ts");
  assert.match(access, /Moves to service_settings flags jsonb once DDL is allowed/);
  assert.match(access, /pg_advisory_xact_lock\(hashtext\('svc_view_cost_margin:'/);
  assert.match(access, /jsonb_set\(/);
  assert.match(access, /INSERT INTO public\.service_import_batches/);
  assert.match(access, /WHERE NOT EXISTS/);
  assert.match(access, /ORDER BY created_at ASC, id ASC LIMIT 1/);
  assert.match(access, /AND status = \$4::text/);
  const importSrc = read("app/lib/service/importServiceTitan.ts");
  assert.match(importSrc, /status IN \('committed', 'failed'\)/);
  assert.doesNotMatch(importSrc, /DELETE FROM public\.service_import_batches/);
});

test("PGlite: concurrent toggles for two techs persist on exactly one sentinel row", async function () {
  const { db, sql } = await pgliteServiceDb();
  const techA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const techB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await Promise.all([
    setViewCostMarginOverride(sql, T1, techA, true, "a"),
    setViewCostMarginOverride(sql, T1, techB, false, "b"),
  ]);
  const map = await loadViewCostMarginMap(sql, T1);
  assert.equal(map[techA], true);
  assert.equal(map[techB], false);
  const rows = await sql(
    "SELECT id, errors FROM public.service_import_batches WHERE tenant_id = $1::uuid AND entity = $2::text AND filename = $3::text AND status = $4::text",
    [T1, VIEW_COST_MARGIN_ENTITY, VIEW_COST_MARGIN_FILENAME, VIEW_COST_MARGIN_STATUS]
  );
  assert.equal(rows.length, 1);
  await db.close();
});

test("PGlite: duplicate sentinel rows — oldest created_at, id wins", async function () {
  const { db, sql } = await pgliteServiceDb();
  const techA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const techB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await setViewCostMarginOverride(sql, T1, techA, true, "old");
  await sql(
    "INSERT INTO public.service_import_batches (" +
      "tenant_id, entity, filename, row_count, inserted, updated, skipped, errors, status, created_by, created_at" +
      ") VALUES ($1::uuid, $2::text, $3::text, 0, 0, 0, 0, $4::jsonb, $5::text, $6::text, now() + interval '1 hour')",
    [
      T1,
      VIEW_COST_MARGIN_ENTITY,
      VIEW_COST_MARGIN_FILENAME,
      JSON.stringify({ viewCostMargin: { [techB]: false } }),
      VIEW_COST_MARGIN_STATUS,
      "newer",
    ]
  );
  const map = await loadViewCostMarginMap(sql, T1);
  assert.equal(map[techA], true);
  assert.equal(Object.prototype.hasOwnProperty.call(map, techB), false);
  const count = await sql(
    "SELECT count(*)::int AS n FROM public.service_import_batches WHERE tenant_id = $1::uuid AND entity = $2::text",
    [T1, VIEW_COST_MARGIN_ENTITY]
  );
  assert.equal(count[0].n, 2);
  await db.close();
});

test("Master-linked technician defaults OFF; explicit ON and unlinked Master stay ON", async function () {
  const { db, sql } = await pgliteServiceDb();
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, active) VALUES ($1::uuid, 'Alex', 'technician', true) RETURNING id",
    [T1]
  );
  const techId = String(tech[0].id);
  const masterLinked = {
    ok: true as const,
    tenantId: T1,
    tenantName: "One",
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    username: "mike",
    isMaster: true,
    techId: techId,
    serviceRole: "manager" as const,
  };
  assert.equal(await actorCanViewCostMargin(masterLinked, sql), false);
  await setViewCostMarginOverride(sql, T1, techId, true, "mike");
  assert.equal(await actorCanViewCostMargin(masterLinked, sql), true);
  const unlinkedMaster = { ...masterLinked, techId: null };
  assert.equal(await actorCanViewCostMargin(unlinkedMaster, sql), true);
  const office = {
    ok: true as const,
    tenantId: T1,
    tenantName: "One",
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    username: "pat",
    isMaster: false,
    techId: null,
    serviceRole: "office" as const,
  };
  assert.equal(await actorCanViewCostMargin(office, sql), true);
  await db.close();
});

test("toggle write: own row blocked; Master-linked technician is not admin tier", async function () {
  const { db, sql } = await pgliteServiceDb();
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, active) VALUES ($1::uuid, 'Alex', 'technician', true) RETURNING id",
    [T1]
  );
  const managerRow = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, active) VALUES ($1::uuid, 'Pat', 'manager', true) RETURNING id",
    [T1]
  );
  const techId = String(tech[0].id);
  const managerId = String(managerRow[0].id);
  const masterLinkedTech = {
    ok: true as const,
    tenantId: T1,
    tenantName: "One",
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    username: "mike",
    isMaster: true,
    techId: techId,
    serviceRole: "manager" as const,
  };
  const unlinkedMaster = { ...masterLinkedTech, techId: null };
  const managerOwn = { ...unlinkedMaster, isMaster: false, serviceRole: "manager" as const, techId: managerId };
  assert.equal(await actorCanToggleCostMargin(masterLinkedTech, sql), false);
  assert.equal(await actorCanToggleCostMargin(unlinkedMaster, sql), true);
  assert.equal(await actorCanToggleCostMargin(managerOwn, sql), true);
  assert.equal(await viewCostMarginWriteError(masterLinkedTech, sql, techId), "You cannot change your own access level.");
  assert.equal(await viewCostMarginWriteError(masterLinkedTech, sql, managerId), "You cannot change this access level.");
  assert.equal(await viewCostMarginWriteError(managerOwn, sql, managerId), "You cannot change your own access level.");
  assert.equal(await viewCostMarginWriteError(unlinkedMaster, sql, techId), null);
  await db.close();
});
