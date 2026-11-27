import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { TECH_FORBIDDEN } from "../../../lib/service/jobsModel";

const TENANT = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const JOB = "11111111-1111-4111-8111-111111111111";
const authBox: { current: unknown } = {
  current: { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" },
};
const assignBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    return { job: { job: { id: JOB, status: "scheduled" } }, overlaps: [] };
  },
};

mock.module(new URL("../../../lib/service/auth.ts", import.meta.url).href, {
  namedExports: {
    requireServiceTenant: async function () {
      return authBox.current;
    },
  },
});

mock.module(new URL("../../../lib/service/jobsStore.ts", import.meta.url).href, {
  namedExports: {
    assignJob: function () {
      return assignBox.impl();
    },
    actorFromAuth: function (auth: unknown) {
      return auth;
    },
  },
});

mock.module(new URL("../../../lib/demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
  },
});

let POST: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;

before(async function () {
  const route = await import(new URL("./[id]/assign/route.ts", import.meta.url).href);
  POST = route.POST;
});

test("assign 200 with overlaps", async function () {
  assignBox.impl = async function () {
    return { job: { job: { id: JOB, status: "scheduled" } }, overlaps: [{ jobId: "x", number: 1047 }] };
  };
  const res = await POST(
    new Request("http://local.test/api/service/jobs/" + JOB + "/assign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ technicianId: JOB, date: "2026-11-27", startHour: 13 }),
    }),
    { params: { id: JOB } }
  );
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.overlaps[0].number, 1047);
});

test("assign 403 for technician", async function () {
  authBox.current = {
    ok: true,
    tenantId: TENANT,
    username: "tech",
    userId: "u",
    isMaster: false,
    techId: JOB,
    serviceRole: "technician",
    tenantName: "Shop",
  };
  const res = await POST(
    new Request("http://local.test/api/service/jobs/" + JOB + "/assign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ technicianId: JOB }),
    }),
    { params: { id: JOB } }
  );
  const body = await res.json();
  assert.equal(res.status, 403);
  assert.equal(body.error, TECH_FORBIDDEN.assign);
  authBox.current = { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" };
});
