import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextResponse } from "next/server";
import { assertServiceSqlBinds, setServiceQueryForTests } from "./b/storeSql";
import { setServiceSqlForTests as setASql } from "./db";
import { createModel, createPart, createServiceItem } from "./pricebookStore";
import { createServiceTechnician } from "./settingsStore";
import { assertAbsent, assertHasCostKeys, assertNoCostKeys } from "./costMarginAssert";
import { loadViewCostMarginMap, setViewCostMarginOverride } from "./costMarginAccess";
import { applyFieldPermissionsSchema, pgliteServiceDb } from "./testHarness";
import type { ServiceRole } from "./types";

const TENANT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TECH_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const LOGIN = {
  alex: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
  bo: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
  sam: "dddddddd-dddd-4ddd-8ddd-ddddddddddd3",
  otherShop: "dddddddd-dddd-4ddd-8ddd-ddddddddddd4",
};
const OWNER_SETUP_SQL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "owner-setup.sql"), "utf8");

const authBox: {
  value:
    | {
        ok: true;
        tenantId: string;
        tenantName: string;
        userId: string;
        username: string;
        isMaster: boolean;
        techId: string | null;
        serviceRole: ServiceRole;
      }
    | { ok: false; response: NextResponse };
} = {
  value: {
    ok: true,
    tenantId: TENANT,
    tenantName: "One",
    userId: USER,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager",
  },
};

mock.module(new URL("./auth.ts", import.meta.url).href, {
  namedExports: {
    requireServiceTenant: async function () {
      return authBox.value;
    },
    serviceRoleCanManage: function (role: ServiceRole) {
      return role === "manager" || role === "office" || role === "dispatcher" || role === "advisor";
    },
  },
});

mock.module(new URL("../demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown) {
      return NextResponse.json(data);
    },
  },
});

let partsGET: (request: Request) => Promise<Response>;
let partsGETId: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let partsPOST: (request: Request) => Promise<Response>;
let servicesGET: (request: Request) => Promise<Response>;
let modelsGET: (request: Request) => Promise<Response>;
let modelsGETId: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let settingsGET: (request: Request) => Promise<Response>;
let settingsPUT: (request: Request) => Promise<Response>;
let techsGET: (request: Request) => Promise<Response>;
let techsPOST: (request: Request) => Promise<Response>;
let techsPATCH: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let techsDELETE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;

before(async function () {
  partsGET = (await import("../../api/service/pricebook/parts/route.ts")).GET;
  partsGETId = (await import("../../api/service/pricebook/parts/[id]/route.ts")).GET;
  partsPOST = (await import("../../api/service/pricebook/parts/route.ts")).POST;
  servicesGET = (await import("../../api/service/pricebook/services/route.ts")).GET;
  modelsGET = (await import("../../api/service/pricebook/models/route.ts")).GET;
  modelsGETId = (await import("../../api/service/pricebook/models/[id]/route.ts")).GET;
  settingsGET = (await import("../../api/service/settings/route.ts")).GET;
  settingsPUT = (await import("../../api/service/settings/route.ts")).PUT;
  techsGET = (await import("../../api/service/technicians/route.ts")).GET;
  techsPOST = (await import("../../api/service/technicians/route.ts")).POST;
  techsPATCH = (await import("../../api/service/technicians/[id]/route.ts")).PATCH;
  techsDELETE = (await import("../../api/service/technicians/[id]/route.ts")).DELETE;
});

afterEach(function () {
  setServiceQueryForTests(null);
  setASql(null);
  authBox.value = {
    ok: true,
    tenantId: TENANT,
    tenantName: "One",
    userId: USER,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager",
  };
});

async function ensureLogin(
  sql: (q: string, p?: unknown[]) => Promise<Record<string, unknown>[]>,
  userId: string,
  tenantId = TENANT
) {
  await sql("INSERT INTO public.users (id) VALUES ($1::uuid) ON CONFLICT (id) DO NOTHING", [userId]);
  await sql(
    "INSERT INTO public.memberships (user_id, tenant_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING",
    [userId, tenantId]
  );
}

async function makeTech(
  sql: (q: string, p?: unknown[]) => Promise<Record<string, unknown>[]>,
  name: string,
  role: ServiceRole,
  userId: string,
  tenantId = TENANT
) {
  await ensureLogin(sql, userId, tenantId);
  return createServiceTechnician(sql, tenantId, { name: name, serviceRole: role, userId: userId });
}

function asRole(
  role: ServiceRole,
  techId: string | null = TECH_ID,
  tenantId = TENANT,
  isMaster?: boolean,
  userId = USER
) {
  authBox.value = {
    ok: true,
    tenantId: tenantId,
    tenantName: "One",
    userId: userId,
    username: role === "technician" ? "tech" : "mike",
    isMaster: isMaster == null ? role === "manager" : isMaster,
    techId: techId,
    serviceRole: role,
  };
}

async function withPglite(
  run: (db: { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }) => Promise<void>
) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec("CREATE ROLE authenticator; CREATE TABLE public.tenants (id uuid PRIMARY KEY, name text);");
    await db.exec("CREATE TABLE IF NOT EXISTS public.users (id uuid PRIMARY KEY)");
    await db.exec(
      "CREATE TABLE public.memberships (user_id uuid NOT NULL, tenant_id uuid NOT NULL REFERENCES public.tenants(id), PRIMARY KEY (user_id, tenant_id));"
    );
    await db.exec(OWNER_SETUP_SQL);
    await applyFieldPermissionsSchema(db);
    await db.query("INSERT INTO public.tenants (id, name) VALUES ($1::uuid, $2::text), ($3::uuid, $4::text)", [
      TENANT,
      "AskMike Shop",
      OTHER,
      "Other Co",
    ]);
    await db.query("INSERT INTO public.users (id) VALUES ($1::uuid), ($2::uuid) ON CONFLICT (id) DO NOTHING", [
      USER,
      TECH_ID,
    ]);
    await db.query(
      "INSERT INTO public.memberships (user_id, tenant_id) VALUES ($1::uuid, $2::uuid), ($3::uuid, $4::uuid), ($5::uuid, $6::uuid) ON CONFLICT DO NOTHING",
      [USER, TENANT, USER, OTHER, TECH_ID, TENANT]
    );
    await db.query(
      "INSERT INTO public.service_settings (tenant_id, labor_rate, labor_cost, tax_rate, target_margin) VALUES ($1::uuid, $2::numeric, $3::numeric, $4::numeric, $5::numeric)",
      [TENANT, 145, 52, 0.07, 0.5]
    );
    await db.query(
      "INSERT INTO public.service_settings (tenant_id, labor_rate, labor_cost, tax_rate, target_margin) VALUES ($1::uuid, $2::numeric, $3::numeric, $4::numeric, $5::numeric)",
      [OTHER, 145, 52, 0.07, 0.5]
    );
    setServiceQueryForTests(async function (text, values) {
      assertServiceSqlBinds(text, values);
      const result = await db.query(text, values);
      return result.rows as Record<string, unknown>[];
    });
    await run(db);
  } finally {
    setServiceQueryForTests(null);
    await db.close();
  }
}

test("pricebook and settings GET: technician default strips keys; manager keeps them", async function () {
  await withPglite(async function (db) {
    const part = await createPart(TENANT, {
      sku: "CAP-455-440",
      name: "Dual run capacitor",
      cost: 14,
      price: 165,
      laborHours: 0.5,
    });
    await createServiceItem(TENANT, { sku: "SVC-DIAG", name: "Diagnostic", cost: 12, price: 89, laborHours: 1 });
    await createModel(TENANT, { sku: "TC16-36", name: "3-ton condenser", cost: 2150, price: 5400, installHours: 8 });

    asRole("manager", null);
    const managerParts = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(managerParts.status, 200);
    const managerBody = await managerParts.json();
    assertHasCostKeys(managerBody, ["cost", "margin", "laborCost", "targetMargin"]);
    assert.equal(managerBody.parts[0].cost, 14);

    const managerPart = await partsGETId(new Request("http://local.test/api/service/pricebook/parts/" + part.id), {
      params: { id: part.id },
    });
    assert.equal(managerPart.status, 200);
    assertHasCostKeys(await managerPart.json(), ["cost", "margin"]);

    const managerSettings = await settingsGET(new Request("http://local.test/api/service/settings"));
    assert.equal(managerSettings.status, 200);
    assertHasCostKeys(await managerSettings.json(), ["laborCost", "targetMargin"]);

    asRole("technician", TECH_ID);
    const techParts = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(techParts.status, 200);
    const techBody = await techParts.json();
    assert.equal(techBody.parts[0].price, 165);
    assertAbsent(techBody.parts[0], "cost", "GET parts[].cost");
    assertAbsent(techBody.parts[0], "margin", "GET parts[].margin");
    assertAbsent(techBody.settings, "laborCost", "GET parts settings.laborCost");
    assertAbsent(techBody.settings, "targetMargin", "GET parts settings.targetMargin");
    assertNoCostKeys(techBody);
    assert.equal(JSON.stringify(techBody).indexOf('"cost":'), -1);
    assert.equal(JSON.stringify(techBody).indexOf('"laborCost":'), -1);

    const techPart = await partsGETId(new Request("http://local.test/api/service/pricebook/parts/" + part.id), {
      params: { id: part.id },
    });
    assert.equal(techPart.status, 200);
    assertNoCostKeys(await techPart.json());

    const techServices = await servicesGET(new Request("http://local.test/api/service/pricebook/services"));
    assert.equal(techServices.status, 200);
    const techServicesBody = await techServices.json();
    assert.equal(techServicesBody.services[0].price, 89);
    assertAbsent(techServicesBody.services[0], "cost", "GET services[].cost");
    assertNoCostKeys(techServicesBody);

    const techModels = await modelsGET(new Request("http://local.test/api/service/pricebook/models"));
    assert.equal(techModels.status, 200);
    const techModelsBody = await techModels.json();
    assert.equal(techModelsBody.models[0].price, 5400);
    assertAbsent(techModelsBody.models[0], "cost", "GET models[].cost");
    assertAbsent(techModelsBody.models[0], "margin", "GET models[].margin");
    assertAbsent(techModelsBody.settings, "laborCost", "GET models settings.laborCost");
    assertAbsent(techModelsBody.settings, "targetMargin", "GET models settings.targetMargin");
    assertNoCostKeys(techModelsBody);

    // Settings GET is office-only (#684). Strip cost/margin with an office actor whose flag is OFF.
    const officeId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const officeUser = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const sql = async function (q: string, p?: unknown[]) {
      return (await db.query(q, p)).rows as Record<string, unknown>[];
    };
    await ensureLogin(sql, officeUser);
    await sql(
      "INSERT INTO public.service_technicians (id, tenant_id, name, user_id, service_role, active) VALUES ($1::uuid, $2::uuid, 'Pat', $3::uuid, 'office', true)",
      [officeId, TENANT, officeUser]
    );
    await setViewCostMarginOverride(sql, TENANT, officeUser, false);
    asRole("office", officeId, TENANT, false, officeUser);
    const officeSettings = await settingsGET(new Request("http://local.test/api/service/settings"));
    assert.equal(officeSettings.status, 200);
    const settingsBody = await officeSettings.json();
    assert.ok(settingsBody.settings);
    assert.equal(Object.prototype.hasOwnProperty.call(settingsBody.settings, "laborRate"), true);
    assertAbsent(settingsBody.settings, "laborCost", "GET settings.laborCost");
    assertAbsent(settingsBody.settings, "targetMargin", "GET settings.targetMargin");
    assertNoCostKeys(settingsBody);
  });
});

test("explicit ON for technician restores keys; explicit OFF for office strips writes too", async function () {
  await withPglite(async function (db) {
    const sql = async function (q: string, p?: unknown[]) {
      return (await db.query(q, p)).rows as Record<string, unknown>[];
    };
    await createPart(TENANT, { sku: "CAP-1", name: "Cap", cost: 14, price: 165, laborHours: 0.5 });
    await sql(
      "INSERT INTO public.service_technicians (id, tenant_id, name, service_role, active) VALUES ($1::uuid, $2::uuid, 'Alex', 'technician', true)",
      [TECH_ID, TENANT]
    );
    await setViewCostMarginOverride(sql, TENANT, USER, true);

    asRole("technician", TECH_ID);
    const onRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(onRes.status, 200);
    assertHasCostKeys(await onRes.json(), ["cost", "laborCost"]);

    const officeId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    await sql(
      "INSERT INTO public.service_technicians (id, tenant_id, name, service_role, active) VALUES ($1::uuid, $2::uuid, 'Pat', 'office', true)",
      [officeId, TENANT]
    );
    await setViewCostMarginOverride(sql, TENANT, USER, false);
    asRole("office", officeId);
    const offRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(offRes.status, 200);
    assertNoCostKeys(await offRes.json());

    const created = await partsPOST(
      new Request("http://local.test/api/service/pricebook/parts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: "NEW-1", name: "New part", cost: 9, price: 40, laborHours: 0.2 }),
      })
    );
    assert.equal(created.status, 200);
    const createdBody = await created.json();
    assert.equal(createdBody.part.price, 40);
    assertNoCostKeys(createdBody);
  });
});

test("admin toggle is admin-only, tenant-scoped, and technicians cannot self-grant", async function () {
  const { db, sql } = await pgliteServiceDb();
  setASql(sql);
  try {
    const t1 = await makeTech(sql, "Alex Ruiz", "technician", LOGIN.alex);
    const t2 = await makeTech(sql, "Other Shop", "technician", LOGIN.otherShop, OTHER);

    asRole("technician", t1.id);
    const selfGrant = await techsPATCH(
      new Request("http://local.test/api/service/technicians/" + t1.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewCostMargin: true }),
      }),
      { params: { id: t1.id } }
    );
    assert.equal(selfGrant.status, 403);
    assert.deepEqual(await selfGrant.json(), { error: "You cannot change technicians." });
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), {});

    asRole("manager", null);
    const listed = await techsGET(new Request("http://local.test/api/service/technicians"));
    assert.equal(listed.status, 200);
    const listBody = await listed.json();
    const alex = listBody.technicians.find(function (row: { id: string }) {
      return row.id === t1.id;
    });
    assert.equal(alex.viewCostMargin, false);

    const patched = await techsPATCH(
      new Request("http://local.test/api/service/technicians/" + t1.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewCostMargin: true }),
      }),
      { params: { id: t1.id } }
    );
    assert.equal(patched.status, 200);
    const patchedBody = await patched.json();
    assert.equal(patchedBody.technician.viewCostMargin, true);
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), { [t1.userId as string]: true });
    assert.deepEqual(await loadViewCostMarginMap(sql, OTHER), {});

    const cross = await techsPATCH(
      new Request("http://local.test/api/service/technicians/" + t2.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewCostMargin: true }),
      }),
      { params: { id: t2.id } }
    );
    assert.equal(cross.status, 404);
    assert.deepEqual(await loadViewCostMarginMap(sql, OTHER), {});

    asRole("manager", null, OTHER);
    const otherPatch = await techsPATCH(
      new Request("http://local.test/api/service/technicians/" + t1.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewCostMargin: false }),
      }),
      { params: { id: t1.id } }
    );
    assert.equal(otherPatch.status, 404);
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), { [t1.userId as string]: true });

    asRole("manager", null);
    await ensureLogin(sql, LOGIN.bo);
    const created = await techsPOST(
      new Request("http://local.test/api/service/technicians", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Bo Hale",
          serviceRole: "office",
          userId: LOGIN.bo,
          viewCostMargin: false,
        }),
      })
    );
    assert.equal(created.status, 200);
    const createdBody = await created.json();
    assert.equal(createdBody.technician.viewCostMargin, false);

    async function patchFlag(id: string, value: boolean) {
      return techsPATCH(
        new Request("http://local.test/api/service/technicians/" + id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ viewCostMargin: value }),
        }),
        { params: { id: id } }
      );
    }

    asRole("advisor", null);
    const advisorDenied = await patchFlag(t1.id, false);
    assert.equal(advisorDenied.status, 403);
    assert.deepEqual(await advisorDenied.json(), { error: "You cannot change technicians." });

    asRole("dispatcher", null);
    const dispatcherDenied = await patchFlag(t1.id, false);
    assert.equal(dispatcherDenied.status, 403);
    assert.deepEqual(await dispatcherDenied.json(), { error: "You cannot change technicians." });

    asRole("technician", t1.id, TENANT, false);
    const technicianDenied = await patchFlag(t1.id, true);
    assert.equal(technicianDenied.status, 403);

    asRole("manager", t1.id, TENANT, true);
    const masterLinkedOwn = await patchFlag(t1.id, false);
    assert.equal(masterLinkedOwn.status, 403);
    assert.deepEqual(await masterLinkedOwn.json(), { error: "You cannot change your own technician record." });
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), {
      [t1.userId as string]: true,
      [LOGIN.bo]: false,
    });

    const otherTech = await makeTech(sql, "Sam Lee", "technician", LOGIN.sam);
    asRole("manager", t1.id, TENANT, true);
    const masterLinkedOther = await patchFlag(otherTech.id, true);
    assert.equal(masterLinkedOther.status, 403);
    assert.deepEqual(await masterLinkedOther.json(), { error: "You cannot change technicians." });

    const managerRow = await createServiceTechnician(sql, TENANT, { name: "Pat Admin", serviceRole: "manager" });
    asRole("manager", managerRow.id, TENANT, false);
    const adminOwn = await patchFlag(managerRow.id, false);
    assert.equal(adminOwn.status, 403);
    assert.deepEqual(await adminOwn.json(), { error: "You cannot change your own technician record." });

    asRole("manager", null, TENANT, true);
    const adminOk = await patchFlag(otherTech.id, true);
    assert.equal(adminOk.status, 200);
    const adminOkBody = await adminOk.json();
    assert.equal(adminOkBody.technician.viewCostMargin, true);

    const settingsDenied = await settingsPUT(
      new Request("http://local.test/api/service/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ laborRate: 145, viewCostMargin: true }),
      })
    );
    assert.equal(settingsDenied.status, 403);
    assert.deepEqual(await settingsDenied.json(), { error: "You cannot change this access level." });
  } finally {
    setASql(null);
    await db.close();
  }
});

test("Master-linked technician defaults OFF; explicit ON and unlinked Master/office keep keys", async function () {
  await withPglite(async function (db) {
    const sql = async function (q: string, p?: unknown[]) {
      return (await db.query(q, p)).rows as Record<string, unknown>[];
    };
    await createPart(TENANT, { sku: "CAP-1", name: "Cap", cost: 14, price: 165, laborHours: 0.5 });
    const t1 = await createServiceTechnician(sql, TENANT, { name: "Alex Ruiz", serviceRole: "technician" });

    asRole("manager", t1.id, TENANT, true);
    const offRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(offRes.status, 200);
    const offBody = await offRes.json();
    assert.equal(offBody.parts[0].price, 165);
    assertNoCostKeys(offBody);

    await setViewCostMarginOverride(sql, TENANT, USER, true);
    const onRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(onRes.status, 200);
    assertHasCostKeys(await onRes.json(), ["cost", "laborCost"]);

    asRole("manager", null, TENANT, true);
    const masterRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(masterRes.status, 200);
    assertHasCostKeys(await masterRes.json(), ["cost", "laborCost"]);

    asRole("office", null, TENANT, false);
    const officeRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(officeRes.status, 200);
    assertHasCostKeys(await officeRes.json(), ["cost", "laborCost"]);
  });
});

test("Master-linked advisor/dispatcher/office cannot grant cost; manager-linked and unlinked Master can", async function () {
  const { db, sql } = await pgliteServiceDb();
  setASql(sql);
  try {
    const target = await makeTech(sql, "Alex Ruiz", "technician", LOGIN.alex);
    const advisor = await createServiceTechnician(sql, TENANT, { name: "Ada Advisor", serviceRole: "advisor" });
    const dispatcher = await createServiceTechnician(sql, TENANT, { name: "Dee Dispatch", serviceRole: "dispatcher" });
    const office = await createServiceTechnician(sql, TENANT, { name: "Ollie Office", serviceRole: "office" });
    const managerRow = await createServiceTechnician(sql, TENANT, { name: "Pat Admin", serviceRole: "manager" });

    async function patchFlag(id: string, value: boolean | null) {
      return techsPATCH(
        new Request("http://local.test/api/service/technicians/" + id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ viewCostMargin: value }),
        }),
        { params: { id: id } }
      );
    }

    asRole("manager", advisor.id, TENANT, true);
    const advisorDenied = await patchFlag(target.id, true);
    assert.equal(advisorDenied.status, 403);
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), {});

    asRole("manager", dispatcher.id, TENANT, true);
    const dispatcherDenied = await patchFlag(target.id, true);
    assert.equal(dispatcherDenied.status, 403);
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), {});

    asRole("manager", office.id, TENANT, true);
    const officeDenied = await patchFlag(target.id, true);
    assert.equal(officeDenied.status, 403);
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), {});

    asRole("manager", managerRow.id, TENANT, true);
    const managerOk = await patchFlag(target.id, true);
    assert.equal(managerOk.status, 200);
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), { [target.userId as string]: true });

    asRole("manager", null, TENANT, true);
    const reset = await patchFlag(target.id, null);
    assert.equal(reset.status, 200);
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), {});
    const resetBody = await reset.json();
    assert.equal(resetBody.technician.viewCostMarginExplicit, false);
    assert.equal(resetBody.technician.viewCostMargin, false);
  } finally {
    setASql(null);
    await db.close();
  }
});

test("technicians PATCH: tech-linked actor in T1 cannot grant in T2; manager-only can", async function () {
  const { db, sql } = await pgliteServiceDb();
  setASql(sql);
  try {
    const actorTech = await makeTech(sql, "Alex Ruiz", "technician", LOGIN.alex);
    const managerActor = await makeTech(sql, "Pat Admin", "manager", LOGIN.bo);
    const target = await makeTech(sql, "Other Shop", "technician", LOGIN.otherShop, OTHER);

    async function patchFlag(id: string, value: boolean | null) {
      return techsPATCH(
        new Request("http://local.test/api/service/technicians/" + id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ viewCostMargin: value }),
        }),
        { params: { id: id } }
      );
    }

    asRole("manager", null, OTHER, true, LOGIN.alex);
    const denied = await patchFlag(target.id, true);
    assert.equal(denied.status, 403);
    assert.deepEqual(await denied.json(), { error: "You cannot change technicians." });
    assert.deepEqual(await loadViewCostMarginMap(sql, OTHER), {});
    assert.ok(actorTech.id);

    asRole("manager", null, OTHER, true, LOGIN.bo);
    const ok = await patchFlag(target.id, true);
    assert.equal(ok.status, 200);
    assert.deepEqual(await loadViewCostMarginMap(sql, OTHER), { [LOGIN.otherShop]: true });
    assert.ok(managerActor.id);
  } finally {
    setASql(null);
    await db.close();
  }
});

test("inactive and deleted actor: default OFF, others 403, own-row flag PATCH 403", async function () {
  const { db, sql } = await pgliteServiceDb();
  setASql(sql);
  try {
    await createPart(TENANT, { sku: "CAP-1", name: "Cap", cost: 14, price: 165, laborHours: 0.5 });
    const own = await makeTech(sql, "Alex Ruiz", "technician", LOGIN.alex);
    const other = await makeTech(sql, "Sam Lee", "technician", LOGIN.bo);

    async function patchFlag(id: string) {
      return techsPATCH(
        new Request("http://local.test/api/service/technicians/" + id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ viewCostMargin: true }),
        }),
        { params: { id: id } }
      );
    }

    async function assertBlocked() {
      asRole("manager", null, TENANT, true, LOGIN.alex);
      const offRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
      assert.equal(offRes.status, 200);
      assertNoCostKeys(await offRes.json());
      const otherDenied = await patchFlag(other.id);
      assert.equal(otherDenied.status, 403);
      assert.deepEqual(await otherDenied.json(), { error: "You cannot change technicians." });
      const ownDenied = await patchFlag(own.id);
      assert.equal(ownDenied.status, 403);
      assert.deepEqual(await ownDenied.json(), { error: "You cannot change your own technician record." });
      assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), {});
    }

    await sql("UPDATE public.service_technicians SET active = FALSE WHERE id = $1::uuid", [own.id]);
    await assertBlocked();
    await sql("UPDATE public.service_technicians SET active = TRUE, deleted_at = now() WHERE id = $1::uuid", [own.id]);
    await assertBlocked();
  } finally {
    setASql(null);
    await db.close();
  }
});

test("Master-linked tech cannot role-change, unlink, deactivate, or DELETE own or other rows", async function () {
  const { db, sql } = await pgliteServiceDb();
  setASql(sql);
  try {
    const own = await createServiceTechnician(sql, TENANT, { name: "Alex Ruiz", serviceRole: "technician" });
    const other = await createServiceTechnician(sql, TENANT, { name: "Sam Lee", serviceRole: "technician" });
    asRole("manager", own.id, TENANT, true);

    async function patch(id: string, body: Record<string, unknown>) {
      return techsPATCH(
        new Request("http://local.test/api/service/technicians/" + id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        { params: { id: id } }
      );
    }

    const roleOwn = await patch(own.id, { serviceRole: "office" });
    assert.equal(roleOwn.status, 403);
    const roleOther = await patch(other.id, { serviceRole: "office" });
    assert.equal(roleOther.status, 403);
    const unlinkOwn = await patch(own.id, { userId: null });
    assert.equal(unlinkOwn.status, 403);
    const unlinkOther = await patch(other.id, { userId: null });
    assert.equal(unlinkOther.status, 403);
    const deactivateOwn = await patch(own.id, { active: false });
    assert.equal(deactivateOwn.status, 403);
    const deactivateOther = await patch(other.id, { active: false });
    assert.equal(deactivateOther.status, 403);
    const delOwn = await techsDELETE(new Request("http://local.test/api/service/technicians/" + own.id, { method: "DELETE" }), {
      params: { id: own.id },
    });
    assert.equal(delOwn.status, 403);
    const delOther = await techsDELETE(new Request("http://local.test/api/service/technicians/" + other.id, { method: "DELETE" }), {
      params: { id: other.id },
    });
    assert.equal(delOther.status, 403);

    const rows = await sql(
      "SELECT id, service_role, user_id, active, deleted_at FROM public.service_technicians WHERE tenant_id = $1::uuid AND id = ANY($2::uuid[])",
      [TENANT, [own.id, other.id]]
    );
    assert.equal(rows.length, 2);
    for (let i = 0; i < rows.length; i++) {
      assert.equal(rows[i].service_role, "technician");
      assert.equal(rows[i].active, true);
      assert.equal(rows[i].deleted_at, null);
    }

    const managerRow = await createServiceTechnician(sql, TENANT, { name: "Pat Admin", serviceRole: "manager" });
    asRole("manager", managerRow.id, TENANT, true);
    const adminRole = await patch(other.id, { serviceRole: "office" });
    assert.equal(adminRole.status, 200);
    const adminBody = await adminRole.json();
    assert.equal(adminBody.technician.serviceRole, "office");

    asRole("manager", managerRow.id, TENANT, true);
    const ownAdmin = await patch(managerRow.id, { serviceRole: "office" });
    assert.equal(ownAdmin.status, 403);
  } finally {
    setASql(null);
    await db.close();
  }
});

test("GET technicians label matches runtime for advisor ON and inactive office OFF", async function () {
  const { db, sql } = await pgliteServiceDb();
  setASql(sql);
  try {
    await createPart(TENANT, { sku: "CAP-1", name: "Cap", cost: 14, price: 165, laborHours: 0.5 });
    const advisor = await makeTech(sql, "Ada Advisor", "advisor", LOGIN.alex);
    const office = await makeTech(sql, "Ollie Office", "office", LOGIN.bo);
    await sql("UPDATE public.service_technicians SET active = FALSE WHERE id = $1::uuid", [office.id]);

    asRole("manager", null, TENANT, true);
    const adminList = await techsGET(new Request("http://local.test/api/service/technicians"));
    assert.equal(adminList.status, 200);
    const adminBody = await adminList.json();
    const ada = adminBody.technicians.find(function (row: { id: string }) {
      return row.id === advisor.id;
    });
    const ollie = adminBody.technicians.find(function (row: { id: string }) {
      return row.id === office.id;
    });
    assert.equal(ada.viewCostMargin, true);
    assert.equal(ada.viewCostMarginExplicit, false);
    assert.equal(ollie.viewCostMargin, false);
    assert.equal(ollie.viewCostMarginExplicit, false);

    asRole("advisor", advisor.id, TENANT, false, LOGIN.alex);
    const onRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(onRes.status, 200);
    assertHasCostKeys(await onRes.json(), ["cost", "margin"]);

    asRole("manager", null, TENANT, true, LOGIN.bo);
    const offRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(offRes.status, 200);
    assertNoCostKeys(await offRes.json());
  } finally {
    setASql(null);
    await db.close();
  }
});

test("GET technicians hides viewCostMargin flags from non-admins; fail-closed missing row is OFF", async function () {
  const { db, sql } = await pgliteServiceDb();
  setASql(sql);
  try {
    const t1 = await createServiceTechnician(sql, TENANT, { name: "Alex Ruiz", serviceRole: "technician" });

    asRole("advisor", null, TENANT, false);
    const advisorList = await techsGET(new Request("http://local.test/api/service/technicians"));
    assert.equal(advisorList.status, 200);
    const advisorBody = await advisorList.json();
    for (let i = 0; i < advisorBody.technicians.length; i++) {
      assert.equal(Object.prototype.hasOwnProperty.call(advisorBody.technicians[i], "viewCostMargin"), false);
    }

    asRole("manager", t1.id, TENANT, true);
    const techList = await techsGET(new Request("http://local.test/api/service/technicians"));
    assert.equal(techList.status, 200);
    const techBody = await techList.json();
    for (let i = 0; i < techBody.technicians.length; i++) {
      assert.equal(Object.prototype.hasOwnProperty.call(techBody.technicians[i], "viewCostMargin"), false);
    }

    asRole("manager", null, TENANT, true);
    const adminList = await techsGET(new Request("http://local.test/api/service/technicians"));
    assert.equal(adminList.status, 200);
    const adminBody = await adminList.json();
    const alex = adminBody.technicians.find(function (row: { id: string }) {
      return row.id === t1.id;
    });
    assert.equal(alex.viewCostMargin, false);
    assert.equal(alex.viewCostMarginExplicit, false);

    asRole("manager", t1.id, TENANT, true);
    await sql("UPDATE public.service_technicians SET active = FALSE WHERE id = $1::uuid", [t1.id]);
    const offRes = await settingsGET(new Request("http://local.test/api/service/settings"));
    assert.equal(offRes.status, 200);
    assertNoCostKeys(await offRes.json());
  } finally {
    setASql(null);
    await db.close();
  }
});

test("missing membership_field_permissions: GET uses role default; PATCH returns 503", async function () {
  const { db, sql } = await pgliteServiceDb();
  setASql(sql);
  try {
    const t1 = await makeTech(sql, "Alex Ruiz", "technician", LOGIN.alex);
    await sql("DROP TABLE public.membership_field_permissions");
    asRole("manager", null, TENANT, true);
    const listed = await techsGET(new Request("http://local.test/api/service/technicians"));
    assert.equal(listed.status, 200);
    const alex = (await listed.json()).technicians.find(function (row: { id: string }) {
      return row.id === t1.id;
    });
    assert.equal(alex.viewCostMargin, false);
    const patched = await techsPATCH(
      new Request("http://local.test/api/service/technicians/" + t1.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewCostMargin: true }),
      }),
      { params: { id: t1.id } }
    );
    assert.equal(patched.status, 503);
    assert.deepEqual(await patched.json(), { error: "field permissions not provisioned" });
  } finally {
    setASql(null);
    await db.close();
  }
});

test("models GET by id is stripped for technicians (withServiceRead gate)", async function () {
  await withPglite(async function () {
    const { createModel } = await import("./pricebookStore");
    const model = await createModel(TENANT, {
      sku: "TC16-36",
      name: "3-ton condenser",
      cost: 2150,
      price: 5400,
      installHours: 8,
    });
    asRole("technician", TECH_ID);
    const res = await modelsGETId(new Request("http://local.test/api/service/pricebook/models/" + model.id), {
      params: { id: model.id },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.model.price, 5400);
    assertNoCostKeys(body);
  });
});
