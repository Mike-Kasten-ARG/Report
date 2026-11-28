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
import { pgliteServiceDb } from "./testHarness";
import type { ServiceRole } from "./types";

const TENANT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TECH_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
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

function asRole(role: ServiceRole, techId: string | null = TECH_ID, tenantId = TENANT, isMaster?: boolean) {
  authBox.value = {
    ok: true,
    tenantId: tenantId,
    tenantName: "One",
    userId: USER,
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
    await db.exec(
      "CREATE TABLE public.memberships (user_id uuid NOT NULL, tenant_id uuid NOT NULL REFERENCES public.tenants(id), PRIMARY KEY (user_id, tenant_id));"
    );
    await db.exec(OWNER_SETUP_SQL);
    await db.query("INSERT INTO public.tenants (id, name) VALUES ($1::uuid, $2::text), ($3::uuid, $4::text)", [
      TENANT,
      "AskMike Shop",
      OTHER,
      "Other Co",
    ]);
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
  await withPglite(async function () {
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

    const techSettings = await settingsGET(new Request("http://local.test/api/service/settings"));
    assert.equal(techSettings.status, 200);
    const settingsBody = await techSettings.json();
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
    await setViewCostMarginOverride(sql, TENANT, TECH_ID, true, "mike");

    asRole("technician", TECH_ID);
    const onRes = await partsGET(new Request("http://local.test/api/service/pricebook/parts"));
    assert.equal(onRes.status, 200);
    assertHasCostKeys(await onRes.json(), ["cost", "laborCost"]);

    const officeId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    await setViewCostMarginOverride(sql, TENANT, officeId, false, "mike");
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
    const t1 = await createServiceTechnician(sql, TENANT, { name: "Alex Ruiz", serviceRole: "technician" });
    const t2 = await createServiceTechnician(sql, OTHER, { name: "Other Shop", serviceRole: "technician" });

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
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), { [t1.id]: true });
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
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), { [t1.id]: true });

    asRole("manager", null);
    const created = await techsPOST(
      new Request("http://local.test/api/service/technicians", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Bo Hale", serviceRole: "office", viewCostMargin: false }),
      })
    );
    assert.equal(created.status, 200);
    const createdBody = await created.json();
    assert.equal(createdBody.technician.viewCostMargin, false);
    const boId = String(createdBody.technician.id);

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
    assert.deepEqual(await advisorDenied.json(), { error: "You cannot change this access level." });

    asRole("dispatcher", null);
    const dispatcherDenied = await patchFlag(t1.id, false);
    assert.equal(dispatcherDenied.status, 403);
    assert.deepEqual(await dispatcherDenied.json(), { error: "You cannot change this access level." });

    asRole("technician", t1.id, TENANT, false);
    const technicianDenied = await patchFlag(t1.id, true);
    assert.equal(technicianDenied.status, 403);

    asRole("manager", t1.id, TENANT, true);
    const masterLinkedOwn = await patchFlag(t1.id, false);
    assert.equal(masterLinkedOwn.status, 403);
    assert.deepEqual(await masterLinkedOwn.json(), { error: "You cannot change your own access level." });
    assert.deepEqual(await loadViewCostMarginMap(sql, TENANT), { [t1.id]: true, [boId]: false });

    const otherTech = await createServiceTechnician(sql, TENANT, { name: "Sam Lee", serviceRole: "technician" });
    asRole("manager", t1.id, TENANT, true);
    const masterLinkedOther = await patchFlag(otherTech.id, true);
    assert.equal(masterLinkedOther.status, 403);
    assert.deepEqual(await masterLinkedOther.json(), { error: "You cannot change this access level." });

    const managerRow = await createServiceTechnician(sql, TENANT, { name: "Pat Admin", serviceRole: "manager" });
    asRole("manager", managerRow.id, TENANT, false);
    const adminOwn = await patchFlag(managerRow.id, false);
    assert.equal(adminOwn.status, 403);
    assert.deepEqual(await adminOwn.json(), { error: "You cannot change your own access level." });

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

    await setViewCostMarginOverride(sql, TENANT, t1.id, true, "mike");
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
