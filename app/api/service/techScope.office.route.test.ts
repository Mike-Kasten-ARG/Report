import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { setServiceSqlForTests } from "../../lib/service/db";
import { TECH_FORBIDDEN } from "../../lib/service/jobsModel";

const TENANT = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const authBox: { current: unknown } = {
  current: {
    ok: true,
    tenantId: TENANT,
    tenantName: "Shop",
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    username: "mike",
    isMaster: true,
    techId: null,
    serviceRole: "manager",
  },
};

function techAuth() {
  return {
    ok: true,
    tenantId: TENANT,
    tenantName: "Shop",
    userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    username: "tech",
    isMaster: false,
    techId: TENANT,
    serviceRole: "technician",
  };
}

function officeAuth(role: "manager" | "office" | "dispatcher" | "advisor") {
  return {
    ok: true,
    tenantId: TENANT,
    tenantName: "Shop",
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    username: "dana",
    isMaster: role === "manager",
    techId: null,
    serviceRole: role,
  };
}

mock.module(new URL("../../lib/service/auth.ts", import.meta.url).href, {
  namedExports: {
    requireServiceTenant: async function () {
      return authBox.current;
    },
    serviceRoleCanManage: function (role: string) {
      return role === "manager" || role === "office" || role === "dispatcher" || role === "advisor";
    },
  },
});

mock.module(new URL("../../lib/service/reportsStore.ts", import.meta.url).href, {
  namedExports: {
    loadServiceReports: async function () {
      return { kpis: { jobs: 1 } };
    },
  },
});

mock.module(new URL("../../lib/service/dashboardStore.ts", import.meta.url).href, {
  namedExports: {
    loadServiceDashboard: async function () {
      return { date: "2026-11-27" };
    },
  },
});

mock.module(new URL("../../lib/service/settingsStore.ts", import.meta.url).href, {
  namedExports: {
    loadServiceSettings: async function () {
      return { settings: { companyName: "Shop" }, persisted: true };
    },
    saveServiceSettings: async function () {
      return { settings: { companyName: "Shop" }, persisted: true };
    },
    listServiceTechnicians: async function () {
      return [{ id: "t1", name: "Alex" }];
    },
    createServiceTechnician: async function () {
      return { id: "t2", name: "Bo" };
    },
  },
});

mock.module(new URL("../../lib/demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
  },
});

mock.module(new URL("../../lib/audit/write.ts", import.meta.url).href, {
  namedExports: {
    writeAuditEvent: async function () {
      return;
    },
    auditActorFromTenant: function (tenant: { userId?: string; username?: string; tenantId?: string }) {
      return {
        actorUserId: tenant && tenant.userId,
        actorUsername: tenant && tenant.username,
        tenantId: tenant && tenant.tenantId,
      };
    },
  },
});

let reportsGET: (request: Request) => Promise<Response>;
let dashboardGET: (request: Request) => Promise<Response>;
let settingsGET: (request: Request) => Promise<Response>;
let settingsPUT: (request: Request) => Promise<Response>;
let techsGET: (request: Request) => Promise<Response>;

before(async function () {
  reportsGET = (await import("./reports/route.ts")).GET;
  dashboardGET = (await import("./dashboard/route.ts")).GET;
  const settings = await import("./settings/route.ts");
  settingsGET = settings.GET;
  settingsPUT = settings.PUT;
  techsGET = (await import("./technicians/route.ts")).GET;
});

afterEach(function () {
  setServiceSqlForTests(null);
});

function dummySql() {
  setServiceSqlForTests(async function () {
    return [];
  });
}

async function asTech403(
  fn: (request: Request) => Promise<Response>,
  url: string,
  init?: RequestInit
): Promise<void> {
  dummySql();
  authBox.current = techAuth();
  const res = await fn(new Request(url, init));
  const body = await res.json();
  assert.equal(res.status, 403);
  assert.equal(body.error, TECH_FORBIDDEN.manage);
}

test("technician gets 403 on reports, dashboard, settings GET, technician list", async function () {
  await asTech403(reportsGET, "http://local.test/api/service/reports");
  await asTech403(dashboardGET, "http://local.test/api/service/dashboard");
  await asTech403(settingsGET, "http://local.test/api/service/settings");
  await asTech403(techsGET, "http://local.test/api/service/technicians");
});

test("technician gets 403 on settings PUT", async function () {
  authBox.current = techAuth();
  const res = await settingsPUT(
    new Request("http://local.test/api/service/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: "{}",
    })
  );
  assert.equal(res.status, 403);
});

test("office and admin still get 200 on reports, dashboard, settings, technician list", async function () {
  dummySql();
  const roles: Array<"manager" | "office" | "dispatcher" | "advisor"> = [
    "manager",
    "office",
    "dispatcher",
    "advisor",
  ];
  for (let i = 0; i < roles.length; i++) {
    authBox.current = officeAuth(roles[i]);
    const reports = await reportsGET(new Request("http://local.test/api/service/reports"));
    assert.equal(reports.status, 200, roles[i] + " reports");
    const dash = await dashboardGET(new Request("http://local.test/api/service/dashboard"));
    assert.equal(dash.status, 200, roles[i] + " dashboard");
    const settings = await settingsGET(new Request("http://local.test/api/service/settings"));
    assert.equal(settings.status, 200, roles[i] + " settings");
    const techs = await techsGET(new Request("http://local.test/api/service/technicians"));
    assert.equal(techs.status, 200, roles[i] + " technicians");
  }
});
