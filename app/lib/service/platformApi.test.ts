import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { SERVICE_SETUP_CODE, SERVICE_SETUP_COPY, setServiceSqlForTests } from "./db";
import { fakeSql, pgErr, T1, USER_A } from "./testHarness";
import type { ServiceRole } from "./types";

const authBox: {
  value:
    | {
        ok: true;
        tenantId: string;
        tenantName: string;
        userId: string;
        username: string;
        isMaster: boolean;
        techId: null;
        serviceRole: ServiceRole;
      }
    | { ok: false; response: NextResponse };
} = {
  value: {
    ok: true,
    tenantId: T1,
    tenantName: "One",
    userId: USER_A,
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

let settingsGET: (request: Request) => Promise<Response>;
let settingsPUT: (request: Request) => Promise<Response>;
let techsPOST: (request: Request) => Promise<Response>;
let dashboardGET: (request: Request) => Promise<Response>;
let reportsGET: (request: Request) => Promise<Response>;

before(async function () {
  settingsGET = (await import("../../api/service/settings/route.ts")).GET;
  settingsPUT = (await import("../../api/service/settings/route.ts")).PUT;
  techsPOST = (await import("../../api/service/technicians/route.ts")).POST;
  dashboardGET = (await import("../../api/service/dashboard/route.ts")).GET;
  reportsGET = (await import("../../api/service/reports/route.ts")).GET;
});

afterEach(function () {
  setServiceSqlForTests(null);
  authBox.value = {
    ok: true,
    tenantId: T1,
    tenantName: "One",
    userId: USER_A,
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager",
  };
});

const req = new Request("http://local.test/api/service/settings");

test("settings GET 503 when the schema is missing", async function () {
  setServiceSqlForTests(fakeSql([{ test: function () { return true; }, error: pgErr("42P01") }]));
  const res = await settingsGET(req);
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: SERVICE_SETUP_COPY, code: SERVICE_SETUP_CODE });
});

test("dashboard and reports GET 503 when the schema is missing", async function () {
  setServiceSqlForTests(fakeSql([{ test: function () { return true; }, error: pgErr("42P01") }]));
  const dash = await dashboardGET(new Request("http://local.test/api/service/dashboard"));
  const reports = await reportsGET(new Request("http://local.test/api/service/reports"));
  assert.equal(dash.status, 503);
  assert.equal((await dash.json()).code, SERVICE_SETUP_CODE);
  assert.equal(reports.status, 503);
  assert.equal((await reports.json()).code, SERVICE_SETUP_CODE);
});

test("technician writes and settings PUT are manager-gated", async function () {
  authBox.value = {
    ok: true,
    tenantId: T1,
    tenantName: "One",
    userId: USER_A,
    username: "tech",
    isMaster: false,
    techId: null,
    serviceRole: "technician",
  };
  const put = await settingsPUT(
    new Request("http://local.test/api/service/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
  );
  assert.equal(put.status, 403);
  assert.deepEqual(await put.json(), { error: "You cannot change settings." });
  const post = await techsPOST(
    new Request("http://local.test/api/service/technicians", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bo" }),
    })
  );
  assert.equal(post.status, 403);
  assert.deepEqual(await post.json(), { error: "You cannot change technicians." });
});

test("requireServiceTenant failure is returned as-is", async function () {
  authBox.value = { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const res = await settingsGET(req);
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "Forbidden" });
});
