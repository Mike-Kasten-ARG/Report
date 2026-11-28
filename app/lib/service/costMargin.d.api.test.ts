import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import {
  D_IDS,
  openServicePglite,
  presentThenSign,
  seedEst3101Catalog,
  seedEst3101Draft,
} from "./_d_pglite";
import { setRequireServiceTenantForTests } from "./dAuth";
import { setServiceSqlForTests } from "./dSql";
import { setViewCostMarginOverride } from "./costMarginAccess";
import { assertAbsent, assertEstimatePayloadStripped, assertHasCostKeys, assertNoCostKeys } from "./costMarginAssert";
import { createInvoiceFromSoldEstimate } from "./invoicesStore";
import type { ServiceRole } from "./types";

mock.module(new URL("../demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
  },
});

const TECH_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TECH_USER = "11111111-1111-1111-1111-111111111111";

async function seedLiveTechOnJob(sql: (q: string, p?: unknown[]) => Promise<unknown[]>) {
  await sql(
    "INSERT INTO public.service_technicians (id, tenant_id, name, user_id, service_role, active) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, 'technician', true)",
    [TECH_ID, D_IDS.tenant, "Alex", TECH_USER]
  );
  await sql("UPDATE public.service_jobs SET technician_id = $2::uuid WHERE id = $1::uuid", [D_IDS.job, TECH_ID]);
}

function auth(role: ServiceRole, techId: string | null = null) {
  return {
    ok: true as const,
    tenantId: D_IDS.tenant,
    username: role === "technician" ? "tech" : "dana",
    userId: "11111111-1111-1111-1111-111111111111",
    techId: techId,
    serviceRole: role,
    isMaster: role === "manager",
    tenantName: "Maple Grove Comfort",
  };
}

let GET_ONE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let GET_LIST: (request: Request) => Promise<Response>;
let POST_CREATE: (request: Request) => Promise<Response>;
let POST_PRESENT: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let GET_INVOICE: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;

before(async function () {
  const list = await import("../../api/service/estimates/route.ts");
  GET_LIST = list.GET;
  POST_CREATE = list.POST;
  GET_ONE = (await import("../../api/service/estimates/[id]/route.ts")).GET;
  POST_PRESENT = (await import("../../api/service/estimates/[id]/present/route.ts")).POST;
  GET_INVOICE = (await import("../../api/service/invoices/[id]/route.ts")).GET;
});

afterEach(function () {
  setRequireServiceTenantForTests(null);
  setServiceSqlForTests(null);
});

test("estimate GET/list/present: technician default strips cost/margin; manager keeps them", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);

  setRequireServiceTenantForTests(async function () {
    return auth("manager");
  });
  const managerRes = await GET_ONE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(managerRes.status, 200);
  const managerBody = await managerRes.json();
  assertHasCostKeys(managerBody, ["cost", "margin", "laborCost", "targetMargin", "snapCost", "profit"]);

  await seedLiveTechOnJob(sql);
  setRequireServiceTenantForTests(async function () {
    return auth("technician", TECH_ID);
  });
  const techRes = await GET_ONE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(techRes.status, 200);
  const techBody = await techRes.json();
  assert.ok(techBody.estimate);
  assert.equal(typeof techBody.estimate.options[0].totals.total, "number");
  assertEstimatePayloadStripped(techBody);
  assert.equal(JSON.stringify(techBody).indexOf('"cost":'), -1);
  assert.equal(JSON.stringify(techBody).indexOf('"laborCost":'), -1);
  assert.equal(JSON.stringify(techBody).indexOf('"targetMargin":'), -1);

  const list = await GET_LIST(new Request("http://local.test/api/service/estimates"));
  assert.equal(list.status, 200);
  assertNoCostKeys(await list.json());

  const presented = await POST_PRESENT(
    new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/present", { method: "POST" }),
    { params: { id: D_IDS.estimate } }
  );
  assert.equal(presented.status, 200);
  assertNoCostKeys(await presented.json());
});

test("estimate GET: Master-linked technician defaults OFF until explicit ON", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  const tech = await sql(
    "INSERT INTO public.service_technicians (tenant_id, name, service_role, active) VALUES ($1::uuid, 'Alex', 'technician', true) RETURNING id",
    [D_IDS.tenant]
  );
  const techId = String(tech[0].id);
  setRequireServiceTenantForTests(async function () {
    return { ...auth("manager"), techId: techId, isMaster: true, serviceRole: "manager" };
  });
  const offRes = await GET_ONE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(offRes.status, 200);
  assertEstimatePayloadStripped(await offRes.json());

  await setViewCostMarginOverride(sql, D_IDS.tenant, "11111111-1111-1111-1111-111111111111", true);
  const onRes = await GET_ONE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(onRes.status, 200);
  assertHasCostKeys(await onRes.json(), ["cost", "laborCost", "targetMargin"]);
});

test("estimate GET: technician with explicit ON keeps cost keys", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await seedLiveTechOnJob(sql);
  await setViewCostMarginOverride(sql, D_IDS.tenant, "11111111-1111-1111-1111-111111111111", true);
  setRequireServiceTenantForTests(async function () {
    return auth("technician", TECH_ID);
  });
  const res = await GET_ONE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(res.status, 200);
  assertHasCostKeys(await res.json(), ["cost", "laborCost", "targetMargin", "materials", "snapCost"]);
});

test("POST create and GET draft/presented strip nested cost keys when OFF", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await seedLiveTechOnJob(sql);
  setRequireServiceTenantForTests(async function () {
    return auth("technician", TECH_ID);
  });

  const created = await POST_CREATE(
    new Request("http://local.test/api/service/estimates", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: D_IDS.job, name: "New" }),
    })
  );
  assert.equal(created.status, 200);
  const createdBody = await created.json();
  assert.ok(createdBody.estimate);
  assertEstimatePayloadStripped(createdBody);
  assertAbsent(createdBody.settings, "laborCost", "POST create settings.laborCost");
  assertAbsent(createdBody.settings, "targetMargin", "POST create settings.targetMargin");

  const draft = await GET_ONE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(draft.status, 200);
  assertEstimatePayloadStripped(await draft.json());

  setRequireServiceTenantForTests(async function () {
    return auth("manager");
  });
  const presented = await POST_PRESENT(
    new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/present", { method: "POST" }),
    { params: { id: D_IDS.estimate } }
  );
  assert.equal(presented.status, 200);
  const presentedBody = await presented.json();
  assert.equal(presentedBody.estimate.status, "presented");
  assertEstimatePayloadStripped(presentedBody);

  setRequireServiceTenantForTests(async function () {
    return auth("technician", TECH_ID);
  });
  const getPresented = await GET_ONE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(getPresented.status, 200);
  assertEstimatePayloadStripped(await getPresented.json());
});

test("admin with permission ON still gets no cost keys on the present payload", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  setRequireServiceTenantForTests(async function () {
    return auth("manager");
  });

  const builder = await GET_ONE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(builder.status, 200);
  const builderBody = await builder.json();
  assertHasCostKeys(builderBody, ["cost", "margin", "profit", "materials", "laborCost", "targetMargin"]);

  const presentGet = await GET_ONE(
    new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "?view=present"),
    { params: { id: D_IDS.estimate } }
  );
  assert.equal(presentGet.status, 200);
  assertEstimatePayloadStripped(await presentGet.json());

  const presentPost = await POST_PRESENT(
    new Request("http://local.test/api/service/estimates/" + D_IDS.estimate + "/present", { method: "POST" }),
    { params: { id: D_IDS.estimate } }
  );
  assert.equal(presentPost.status, 200);
  assertEstimatePayloadStripped(await presentPost.json());
});

test("invoice GET strips company laborCost and targetMargin when OFF", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const created = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate, createdBy: "dana" });

  setRequireServiceTenantForTests(async function () {
    return auth("manager");
  });
  const managerInv = await GET_INVOICE(new Request("http://local.test/api/service/invoices/" + created.invoice.id), {
    params: { id: created.invoice.id },
  });
  assert.equal(managerInv.status, 200);
  const managerBody = await managerInv.json();
  assertHasCostKeys(managerBody.invoice.company, ["laborCost", "targetMargin"]);

  await seedLiveTechOnJob(sql);
  setRequireServiceTenantForTests(async function () {
    return auth("technician", TECH_ID);
  });
  const techInv = await GET_INVOICE(new Request("http://local.test/api/service/invoices/" + created.invoice.id), {
    params: { id: created.invoice.id },
  });
  assert.equal(techInv.status, 200);
  const techBody = await techInv.json();
  assertAbsent(techBody.invoice.company, "laborCost", "GET invoice.company.laborCost");
  assertAbsent(techBody.invoice.company, "targetMargin", "GET invoice.company.targetMargin");
  assertNoCostKeys(techBody);
});
