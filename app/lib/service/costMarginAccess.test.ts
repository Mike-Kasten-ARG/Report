import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  actorCanToggleCostMargin,
  actorCanViewCostMargin,
  attachMembershipViewCostMargin,
  attachViewCostMarginFlags,
  clearViewCostMarginOverride,
  FIELD_PERMISSIONS_NOT_PROVISIONED,
  isCostMarginStripKey,
  isFieldPermissionsNotProvisioned,
  loadViewCostMarginMap,
  resolveViewCostMargin,
  setViewCostMarginOverride,
  STRIP_KEYS,
  stripCostMargin,
  saveMembershipViewCostMargins,
  SELF_TECH_WRITE_ERROR,
  TECHNICIANS_WRITE_ERROR,
  userMasterFlagWriteError,
  viewCostMarginAccessLabel,
  viewCostMarginDefaultFromLinks,
  viewCostMarginRoleDefault,
  viewCostMarginWriteError,
} from "./costMarginAccess";
import { pgErr, pgliteServiceDb, T1, T2, USER_A, USER_B } from "./testHarness";
import { assertNoCostKeys } from "./costMarginAssert";
import {
  clearFlag,
  load,
  parseAllowedFields,
  setFlag,
  VIEW_COST_MARGIN_FIELD,
} from "../auth/fieldPermissions";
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

test("view default from links: technician any status OFF; active non-tech ON; inactive/deleted non-tech OFF", function () {
  assert.equal(viewCostMarginDefaultFromLinks([]), true);
  assert.equal(viewCostMarginDefaultFromLinks([{ role: "technician", active: true, deleted: false }]), false);
  assert.equal(viewCostMarginDefaultFromLinks([{ role: "technician", active: false, deleted: false }]), false);
  assert.equal(viewCostMarginDefaultFromLinks([{ role: "technician", active: true, deleted: true }]), false);
  assert.equal(viewCostMarginDefaultFromLinks([{ role: "advisor", active: true, deleted: false }]), true);
  assert.equal(viewCostMarginDefaultFromLinks([{ role: "dispatcher", active: true, deleted: false }]), true);
  assert.equal(viewCostMarginDefaultFromLinks([{ role: "office", active: true, deleted: false }]), true);
  assert.equal(viewCostMarginDefaultFromLinks([{ role: "manager", active: true, deleted: false }]), true);
  assert.equal(viewCostMarginDefaultFromLinks([{ role: "advisor", active: false, deleted: false }]), false);
  assert.equal(viewCostMarginDefaultFromLinks([{ role: "office", active: true, deleted: true }]), false);
  assert.equal(viewCostMarginAccessLabel(true, false), "Default (On)");
  assert.equal(viewCostMarginAccessLabel(false, false), "Default (Off)");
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

test("parseAllowedFields ignores non-boolean values", function () {
  assert.deepEqual(parseAllowedFields({ viewCostMargin: true, other: false, c: null, d: "yes" }), {
    viewCostMargin: true,
    other: false,
  });
  assert.deepEqual(parseAllowedFields("not-json"), {});
  assert.deepEqual(parseAllowedFields([]), {});
});

test("PGlite: override write is tenant_id + user_id scoped; import_batches is unused", async function () {
  const { db, sql } = await pgliteServiceDb();
  await setViewCostMarginOverride(sql, T1, USER_A, true);
  await setViewCostMarginOverride(sql, T2, USER_B, false);
  const map1 = await loadViewCostMarginMap(sql, T1);
  const map2 = await loadViewCostMarginMap(sql, T2);
  assert.deepEqual(map1, { [USER_A]: true });
  assert.deepEqual(map2, { [USER_B]: false });
  assert.equal(Object.prototype.hasOwnProperty.call(map1, USER_B), false);

  const rows = await sql(
    "SELECT user_id, tenant_id, allowed_fields FROM public.membership_field_permissions"
  );
  assert.equal(rows.length, 2);
  const batches = await sql("SELECT id FROM public.service_import_batches WHERE tenant_id = $1::uuid", [T1]);
  assert.equal(batches.length, 0);
  const cross = await sql(
    "UPDATE public.membership_field_permissions SET allowed_fields = $3::jsonb WHERE tenant_id = $1::uuid AND user_id = $2::uuid RETURNING user_id",
    [T2, USER_A, JSON.stringify({ viewCostMargin: false })]
  );
  assert.equal(cross.length, 0);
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
  await sql("UPDATE public.service_technicians SET user_id = $1::uuid WHERE id = $2::uuid", [USER_A, flagged[0].id]);
  await sql("UPDATE public.service_technicians SET user_id = $1::uuid WHERE id = $2::uuid", [USER_B, flagged[1].id]);
  techs[0].userId = USER_A;
  techs[1].userId = USER_B;
  await setViewCostMarginOverride(sql, T1, USER_A, true);
  await setViewCostMarginOverride(sql, T1, USER_B, false);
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
  assert.doesNotMatch(read("app/lib/service/owner-setup.sql"), /view_cost_margin|user_permissions|membership_field_permissions/);
  const access = read("app/lib/service/costMarginAccess.ts");
  assert.match(access, /membership_field_permissions/);
  assert.doesNotMatch(access, /service_import_batches/);
  assert.doesNotMatch(access, /CREATE TABLE IF NOT EXISTS/i);
  assert.match(
    access,
    /SELECT service_role, active, \(deleted_at IS NOT NULL\) AS deleted FROM public\.service_technicians WHERE user_id = \$1::uuid/
  );
  assert.match(
    access,
    /SELECT count\(\*\)::int AS n FROM public\.service_technicians WHERE user_id = \$1::uuid AND service_role IN \('technician', 'advisor', 'dispatcher', 'office'\)/
  );
  assert.doesNotMatch(
    access,
    /SELECT count\(\*\)::int AS n FROM public\.service_technicians WHERE user_id = \$1::uuid AND service_role IN \('technician', 'advisor', 'dispatcher', 'office'\) AND (active|deleted_at)/
  );
  const store = read("app/lib/auth/fieldPermissions.ts");
  assert.match(store, /ON CONFLICT \(user_id, tenant_id\) DO UPDATE SET/);
  assert.match(store, /jsonb_set\(/);
  assert.match(store, /allowed_fields - \$3::text/);
  assert.doesNotMatch(store, /CREATE TABLE IF NOT EXISTS/i);
  const importSrc = read("app/lib/service/importServiceTitan.ts");
  assert.match(importSrc, /status IN \('committed', 'failed'\)/);
});

test("PGlite: sequential toggles persist one row per user (real-PG race is scripts/service-cost-margin-pg-race.mjs)", async function () {
  const { db, sql } = await pgliteServiceDb();
  await setViewCostMarginOverride(sql, T1, USER_A, true);
  await setViewCostMarginOverride(sql, T1, USER_B, false);
  const map = await loadViewCostMarginMap(sql, T1);
  assert.equal(map[USER_A], true);
  assert.equal(map[USER_B], false);
  const rows = await sql("SELECT user_id FROM public.membership_field_permissions WHERE tenant_id = $1::uuid", [T1]);
  assert.equal(rows.length, 2);
  await setFlag(sql, USER_A, T1, "otherKey", true);
  const fields = await load(sql, USER_A, T1);
  assert.equal(fields[VIEW_COST_MARGIN_FIELD], true);
  assert.equal(fields.otherKey, true);
  await db.close();
});

test("missing table: reads fall back to role default; writes throw 503 provisioned error", async function () {
  const missing = pgErr("42P01", 'relation "membership_field_permissions" does not exist');
  const sql = async function (q: string) {
    if (String(q).indexOf("service_technicians") >= 0) return [];
    throw missing;
  };
  const master = {
    ok: true as const,
    tenantId: T1,
    tenantName: "One",
    userId: USER_A,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager" as const,
  };
  assert.equal(await actorCanViewCostMargin(master, sql), true);
  const techActor = { ...master, techId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", serviceRole: "technician" as const };
  assert.equal(await actorCanViewCostMargin(techActor, sql), false);
  await assert.rejects(
    function () {
      return setViewCostMarginOverride(sql, T1, USER_A, true);
    },
    function (e: unknown) {
      assert.equal(isFieldPermissionsNotProvisioned(e), true);
      assert.equal((e as { message: string }).message, FIELD_PERMISSIONS_NOT_PROVISIONED);
      return true;
    }
  );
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
  await setViewCostMarginOverride(sql, T1, USER_A, true);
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

test("runtime default matches GET label for each role and status", async function () {
  const { db, sql } = await pgliteServiceDb();
  const { mapTechnicianRow } = await import("./settingsStore");
  const roles: ServiceRole[] = ["technician", "advisor", "dispatcher", "office", "manager"];
  const statuses: Array<"active" | "inactive" | "deleted"> = ["active", "inactive", "deleted"];

  function expectedView(role: ServiceRole, status: "active" | "inactive" | "deleted") {
    if (role === "technician") return false;
    return status === "active";
  }

  const actor = {
    ok: true as const,
    tenantId: T1,
    tenantName: "One",
    userId: USER_A,
    username: "mike",
    isMaster: true,
    techId: null as string | null,
    serviceRole: "manager" as const,
  };

  for (let r = 0; r < roles.length; r++) {
    for (let s = 0; s < statuses.length; s++) {
      const role = roles[r];
      const status = statuses[s];
      await sql("DELETE FROM public.service_technicians WHERE user_id = $1::uuid", [USER_A]);
      const inserted = await sql(
        "INSERT INTO public.service_technicians (tenant_id, name, service_role, user_id, active) VALUES ($1::uuid, $2, $3, $4::uuid, true) RETURNING id, tenant_id, user_id, name, initials, trade, service_role, color_hue, phone, email, active, sort_order, external_ref, created_at, updated_at, deleted_at",
        [T1, role, role, USER_A]
      );
      const id = String(inserted[0].id);
      if (status === "inactive") {
        await sql("UPDATE public.service_technicians SET active = FALSE WHERE id = $1::uuid", [id]);
      }
      if (status === "deleted") {
        await sql("UPDATE public.service_technicians SET deleted_at = now() WHERE id = $1::uuid", [id]);
      }
      const rows = await sql(
        "SELECT id, tenant_id, user_id, name, initials, trade, service_role, color_hue, phone, email, active, sort_order, external_ref, created_at, updated_at, deleted_at FROM public.service_technicians WHERE id = $1::uuid",
        [id]
      );
      const tech = mapTechnicianRow(rows[0]);
      const want = expectedView(role, status);
      actor.techId = status === "active" ? id : null;
      actor.serviceRole = status === "active" ? role : "manager";
      actor.isMaster = role === "technician" || status !== "active";
      const runtime = await actorCanViewCostMargin(actor, sql);
      assert.equal(runtime, want, role + " " + status + " runtime");
      const flagged = await attachViewCostMarginFlags(sql, T1, [tech]);
      assert.equal(flagged[0].viewCostMargin, runtime, role + " " + status + " GET flag");
      assert.equal(flagged[0].viewCostMarginExplicit, false);
      assert.equal(viewCostMarginAccessLabel(flagged[0].viewCostMargin === true, false), want ? "Default (On)" : "Default (Off)");
      const memberships = await attachMembershipViewCostMargin(sql, [
        { id: USER_A, memberships: [{ tenantId: T1 }] },
      ]);
      assert.equal(memberships[0].memberships[0].viewCostMargin, runtime, role + " " + status + " User Master");
      if (role !== "manager") {
        assert.equal(await actorCanToggleCostMargin(actor, sql), false, role + " " + status + " write deny");
      }
    }
  }

  await sql("DELETE FROM public.service_technicians WHERE user_id = $1::uuid", [USER_A]);
  const unlinkedMaster = {
    ok: true as const,
    tenantId: T1,
    tenantName: "One",
    userId: USER_A,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager" as const,
  };
  assert.equal(await actorCanViewCostMargin(unlinkedMaster, sql), true);
  const techLinked = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, user_id, active) VALUES ($1::uuid, 'Alex', 'technician', $2::uuid, true) RETURNING id",
    [T1, USER_A]
  );
  const masterLinked = { ...unlinkedMaster, techId: String(techLinked[0].id) };
  assert.equal(await actorCanViewCostMargin(masterLinked, sql), false);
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
  assert.equal(await viewCostMarginWriteError(masterLinkedTech, sql, techId), "You cannot change your own technician record.");
  assert.equal(await viewCostMarginWriteError(masterLinkedTech, sql, managerId), "You cannot change technicians.");
  assert.equal(await viewCostMarginWriteError(managerOwn, sql, managerId), "You cannot change your own technician record.");
  assert.equal(await viewCostMarginWriteError(unlinkedMaster, sql, techId), null);
  await db.close();
});

test("Master linked to advisor/dispatcher/office cannot toggle; manager-linked and unlinked Master can", async function () {
  const { db, sql } = await pgliteServiceDb();
  async function insertRole(role: string) {
    const rows = await sql(
      "INSERT INTO public.service_technicians (tenant_id, name, service_role, active) VALUES ($1::uuid, $2, $3, true) RETURNING id",
      [T1, role, role]
    );
    return String(rows[0].id);
  }
  const advisorId = await insertRole("advisor");
  const dispatcherId = await insertRole("dispatcher");
  const officeId = await insertRole("office");
  const managerId = await insertRole("manager");
  function masterLinked(techId: string) {
    return {
      ok: true as const,
      tenantId: T1,
      tenantName: "One",
      userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      username: "mike",
      isMaster: true,
      techId: techId,
      serviceRole: "manager" as const,
    };
  }
  assert.equal(await actorCanToggleCostMargin(masterLinked(advisorId), sql), false);
  assert.equal(await actorCanToggleCostMargin(masterLinked(dispatcherId), sql), false);
  assert.equal(await actorCanToggleCostMargin(masterLinked(officeId), sql), false);
  assert.equal(await actorCanToggleCostMargin(masterLinked(managerId), sql), true);
  assert.equal(await actorCanToggleCostMargin({ ...masterLinked(managerId), techId: null }, sql), true);
  await db.close();
});

test("User Master flag write: self and technician-linked Master are 403", async function () {
  const { db, sql } = await pgliteServiceDb();
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, user_id, active) VALUES ($1::uuid, 'Alex', 'technician', $2::uuid, true) RETURNING id",
    [T1, USER_A]
  );
  assert.equal(await userMasterFlagWriteError(sql, USER_A, USER_A, T1), "You cannot change your own user record.");
  assert.equal(await userMasterFlagWriteError(sql, USER_A, USER_B, T1), "You cannot change technicians.");
  assert.equal(await userMasterFlagWriteError(sql, USER_B, USER_A, T1), null);
  assert.ok(tech[0].id);
  await db.close();
});

test("User Master flag write is any-tenant: tech in T1 cannot write T2; manager-only can", async function () {
  const { db, sql } = await pgliteServiceDb();
  await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, user_id, active) VALUES ($1::uuid, 'Alex', 'technician', $2::uuid, true)",
    [T1, USER_A]
  );
  assert.equal(await userMasterFlagWriteError(sql, USER_A, USER_B, T2), TECHNICIANS_WRITE_ERROR);
  await assert.rejects(
    function () {
      return saveMembershipViewCostMargins(sql, USER_A, USER_B, [{ tenantId: T2, viewCostMargin: true }]);
    },
    function (e: unknown) {
      const row = e as { status?: unknown; message?: unknown };
      assert.equal(row.status, 403);
      assert.equal(row.message, TECHNICIANS_WRITE_ERROR);
      return true;
    }
  );
  const denied = await loadViewCostMarginMap(sql, T2);
  assert.equal(Object.prototype.hasOwnProperty.call(denied, USER_B), false);

  await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, user_id, active) VALUES ($1::uuid, 'Pat', 'manager', $2::uuid, true)",
    [T1, USER_B]
  );
  assert.equal(await userMasterFlagWriteError(sql, USER_B, USER_A, T2), null);
  await saveMembershipViewCostMargins(sql, USER_B, USER_A, [{ tenantId: T2, viewCostMargin: true }]);
  const allowed = await loadViewCostMarginMap(sql, T2);
  assert.equal(allowed[USER_A], true);

  const masterInT2 = {
    ok: true as const,
    tenantId: T2,
    tenantName: "Two",
    userId: USER_A,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager" as const,
  };
  assert.equal(await actorCanToggleCostMargin(masterInT2, sql), false);
  assert.equal(await actorCanToggleCostMargin({ ...masterInT2, userId: USER_B }, sql), true);

  const boom: typeof sql = async function () {
    throw new Error("lookup failed");
  };
  assert.equal(await userMasterFlagWriteError(boom, USER_B, USER_A, T2), TECHNICIANS_WRITE_ERROR);
  await db.close();
});

test("inactive or deleted non-manager link: default OFF, writes 403, own-row self-grant 403", async function () {
  const { db, sql } = await pgliteServiceDb();
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, user_id, active) VALUES ($1::uuid, 'Alex', 'technician', $2::uuid, true) RETURNING id",
    [T1, USER_A]
  );
  const ownId = String(tech[0].id);
  const other = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, user_id, active) VALUES ($1::uuid, 'Pat', 'technician', $2::uuid, true) RETURNING id",
    [T1, USER_B]
  );
  const otherId = String(other[0].id);
  const actor = {
    ok: true as const,
    tenantId: T1,
    tenantName: "One",
    userId: USER_A,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager" as const,
  };

  async function assertBlockedState() {
    assert.equal(await actorCanViewCostMargin(actor, sql), false);
    assert.equal(await actorCanToggleCostMargin(actor, sql), false);
    assert.equal(await userMasterFlagWriteError(sql, USER_A, USER_B, T1), TECHNICIANS_WRITE_ERROR);
    assert.equal(await viewCostMarginWriteError(actor, sql, otherId), TECHNICIANS_WRITE_ERROR);
    assert.equal(await viewCostMarginWriteError(actor, sql, ownId), SELF_TECH_WRITE_ERROR);
    await assert.rejects(
      function () {
        return saveMembershipViewCostMargins(sql, USER_A, USER_B, [{ tenantId: T1, viewCostMargin: true }]);
      },
      function (e: unknown) {
        assert.equal((e as { status?: unknown }).status, 403);
        return true;
      }
    );
    const map = await loadViewCostMarginMap(sql, T1);
    assert.equal(Object.prototype.hasOwnProperty.call(map, USER_A), false);
    assert.equal(Object.prototype.hasOwnProperty.call(map, USER_B), false);
  }

  await sql("UPDATE public.service_technicians SET active = FALSE WHERE id = $1::uuid", [ownId]);
  await assertBlockedState();
  await setViewCostMarginOverride(sql, T1, USER_A, true);
  assert.equal(await actorCanViewCostMargin(actor, sql), true);
  await clearViewCostMarginOverride(sql, T1, USER_A);

  await sql("UPDATE public.service_technicians SET active = TRUE, deleted_at = now() WHERE id = $1::uuid", [ownId]);
  await assertBlockedState();
  await db.close();
});

test("actorCanViewCostMargin catch is fail-closed even when techId is null", async function () {
  const boom: (q: string, p?: unknown[]) => Promise<Record<string, unknown>[]> = async function () {
    throw new Error("lookup failed");
  };
  const unlinked = {
    ok: true as const,
    tenantId: T1,
    tenantName: "One",
    userId: USER_A,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager" as const,
  };
  assert.equal(await actorCanViewCostMargin(unlinked, boom), false);
});

test("fail closed: missing, inactive, deleted, or lookup error is OFF and non-admin", async function () {
  const { db, sql } = await pgliteServiceDb();
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, active) VALUES ($1::uuid, 'Alex', 'technician', true) RETURNING id",
    [T1]
  );
  const techId = String(tech[0].id);
  const actor = {
    ok: true as const,
    tenantId: T1,
    tenantName: "One",
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    username: "mike",
    isMaster: true,
    techId: techId,
    serviceRole: "manager" as const,
  };
  await sql("UPDATE public.service_technicians SET active = FALSE WHERE id = $1::uuid", [techId]);
  assert.equal(await actorCanViewCostMargin(actor, sql), false);
  assert.equal(await actorCanToggleCostMargin(actor, sql), false);
  await sql("UPDATE public.service_technicians SET active = TRUE, deleted_at = now() WHERE id = $1::uuid", [techId]);
  assert.equal(await actorCanViewCostMargin(actor, sql), false);
  assert.equal(await actorCanToggleCostMargin(actor, sql), false);
  const missing = { ...actor, techId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" };
  assert.equal(await actorCanViewCostMargin(missing, sql), false);
  assert.equal(await actorCanToggleCostMargin(missing, sql), false);
  const boom: typeof sql = async function () {
    throw new Error("lookup failed");
  };
  assert.equal(await actorCanViewCostMargin(actor, boom), false);
  assert.equal(await actorCanToggleCostMargin(actor, boom), false);
  await db.close();
});

test("clearViewCostMarginOverride removes the user key (reset to default)", async function () {
  const { db, sql } = await pgliteServiceDb();
  await setViewCostMarginOverride(sql, T1, USER_A, true);
  await setViewCostMarginOverride(sql, T1, USER_B, false);
  await clearViewCostMarginOverride(sql, T1, USER_A);
  const map = await loadViewCostMarginMap(sql, T1);
  assert.equal(Object.prototype.hasOwnProperty.call(map, USER_A), false);
  assert.equal(map[USER_B], false);
  const fields = await load(sql, USER_A, T1);
  assert.equal(Object.prototype.hasOwnProperty.call(fields, VIEW_COST_MARGIN_FIELD), false);
  await db.close();
});

test("upsert jsonb_set keeps other keys on the same membership row", async function () {
  const { db, sql } = await pgliteServiceDb();
  await setFlag(sql, USER_A, T1, "alpha", true);
  await setFlag(sql, USER_A, T1, VIEW_COST_MARGIN_FIELD, false);
  await setFlag(sql, USER_A, T1, "beta", true);
  const fields = await load(sql, USER_A, T1);
  assert.equal(fields.alpha, true);
  assert.equal(fields[VIEW_COST_MARGIN_FIELD], false);
  assert.equal(fields.beta, true);
  const rows = await sql("SELECT count(*)::int AS n FROM public.membership_field_permissions WHERE user_id = $1::uuid", [
    USER_A,
  ]);
  assert.equal(rows[0].n, 1);
  await clearFlag(sql, USER_A, T1, "alpha");
  const after = await load(sql, USER_A, T1);
  assert.equal(Object.prototype.hasOwnProperty.call(after, "alpha"), false);
  assert.equal(after.beta, true);
  await db.close();
});

