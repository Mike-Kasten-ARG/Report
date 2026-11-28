import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { D_IDS, openServicePglite, seedEst3101Catalog, seedEst3101Draft } from "./_d_pglite";
import { setRequireServiceTenantForTests } from "./dAuth";
import { setServiceSqlForTests } from "./dSql";
import { setViewCostMarginOverride } from "./costMarginAccess";
import { assertHasCostKeys, assertNoCostKeys } from "./costMarginAssert";
import type { ServiceRole } from "./types";

mock.module(new URL("../demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
  },
});

const TECH_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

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
let POST_PRESENT: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;

before(async function () {
  GET_LIST = (await import("../../api/service/estimates/route.ts")).GET;
  GET_ONE = (await import("../../api/service/estimates/[id]/route.ts")).GET;
  POST_PRESENT = (await import("../../api/service/estimates/[id]/present/route.ts")).POST;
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
  assertNoCostKeys(techBody);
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

test("estimate GET: technician with explicit ON keeps cost keys", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await setViewCostMarginOverride(sql, D_IDS.tenant, TECH_ID, true, "dana");
  setRequireServiceTenantForTests(async function () {
    return auth("technician", TECH_ID);
  });
  const res = await GET_ONE(new Request("http://local.test/api/service/estimates/" + D_IDS.estimate), {
    params: { id: D_IDS.estimate },
  });
  assert.equal(res.status, 200);
  assertHasCostKeys(await res.json(), ["cost", "laborCost", "targetMargin"]);
});
