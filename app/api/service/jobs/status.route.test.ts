import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { serviceClientError } from "../../../lib/service/db";
import { illegalTransitionMessage } from "../../../lib/service/jobsModel";

const TENANT = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const JOB = "11111111-1111-4111-8111-111111111111";
const authBox: { current: unknown } = { current: { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" } };
const statusBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    return { job: { job: { id: JOB, status: "dispatched" } } };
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
    setJobStatus: function () {
      return statusBox.impl();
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
  const route = await import(new URL("./[id]/status/route.ts", import.meta.url).href);
  POST = route.POST;
});

test("status 200", async function () {
  statusBox.impl = async function () {
    return { job: { job: { id: JOB, status: "dispatched" } } };
  };
  const res = await POST(
    new Request("http://local.test/api/service/jobs/" + JOB + "/status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "dispatched" }),
    }),
    { params: { id: JOB } }
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.job.job.status, "dispatched");
});

test("status 409 illegal", async function () {
  statusBox.impl = async function () {
    throw serviceClientError(409, illegalTransitionMessage("done", "invoiced"));
  };
  const res = await POST(
    new Request("http://local.test/api/service/jobs/" + JOB + "/status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "invoiced" }),
    }),
    { params: { id: JOB } }
  );
  const body = await res.json();
  assert.equal(res.status, 409);
  assert.match(body.error, /Can't move a done job to invoiced/);
});

test("status 404 bad id", async function () {
  const res = await POST(
    new Request("http://local.test/api/service/jobs/not-a-uuid/status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "dispatched" }),
    }),
    { params: { id: "not-a-uuid" } }
  );
  assert.equal(res.status, 404);
});

test("status 401", async function () {
  authBox.current = { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const res = await POST(
    new Request("http://local.test/api/service/jobs/" + JOB + "/status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "dispatched" }),
    }),
    { params: { id: JOB } }
  );
  assert.equal(res.status, 401);
  authBox.current = { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" };
});
