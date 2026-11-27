import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_CODE } from "../../../lib/tenantScopeConstants";
import { SERVICE_SETUP_CODE, SERVICE_SETUP_COPY } from "../../../lib/service/db";
import { TECH_FORBIDDEN } from "../../../lib/service/jobsModel";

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

const listBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    return { jobs: [], counts: { all: 0 }, total: 0 };
  },
};
const createBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    return { job: { job: { id: "j1", number: 1001 } }, overlaps: [] };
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
    listJobs: function () {
      return listBox.impl();
    },
    createJob: function () {
      return createBox.impl();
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

let GET: (request: Request) => Promise<Response>;
let POST: (request: Request) => Promise<Response>;

before(async function () {
  const route = await import("./route.ts");
  GET = route.GET;
  POST = route.POST;
});

function req(url: string, init?: RequestInit) {
  return new Request(url, init);
}

test("jobs GET 200 shape", async function () {
  authBox.current = { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" };
  listBox.impl = async function () {
    return { jobs: [{ id: "j", number: 1001, status: "unassigned" }], counts: { all: 1, unassigned: 1 }, total: 1 };
  };
  const res = await GET(req("http://local.test/api/service/jobs"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.total, 1);
  assert.equal(body.jobs.length, 1);
});

test("jobs GET 401", async function () {
  authBox.current = { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const res = await GET(req("http://local.test/api/service/jobs"));
  assert.equal(res.status, 401);
});

test("jobs GET 400 pick one tenant", async function () {
  authBox.current = {
    ok: false,
    response: NextResponse.json({ error: PICK_ONE_TENANT, code: PICK_ONE_TENANT_CODE }, { status: 400 }),
  };
  const res = await GET(req("http://local.test/api/service/jobs"));
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, PICK_ONE_TENANT);
  assert.equal(body.code, PICK_ONE_TENANT_CODE);
});

test("jobs GET 403 when technician has no techId", async function () {
  authBox.current = {
    ok: true,
    tenantId: TENANT,
    username: "tech",
    userId: "u",
    isMaster: false,
    techId: null,
    serviceRole: "technician",
    tenantName: "Shop",
  };
  const res = await GET(req("http://local.test/api/service/jobs"));
  const body = await res.json();
  assert.equal(res.status, 403);
  assert.equal(body.error, TECH_FORBIDDEN.manage);
});

test("jobs POST 403 for technician", async function () {
  authBox.current = {
    ok: true,
    tenantId: TENANT,
    username: "tech",
    userId: "u",
    isMaster: false,
    techId: "t1",
    serviceRole: "technician",
    tenantName: "Shop",
  };
  const res = await POST(
    req("http://local.test/api/service/jobs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ customerId: TENANT, locationId: TENANT }),
    })
  );
  const body = await res.json();
  assert.equal(res.status, 403);
  assert.equal(body.error, TECH_FORBIDDEN.create);
});

test("jobs GET 503 setup message hides SQL", async function () {
  authBox.current = { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" };
  listBox.impl = async function () {
    throw Object.assign(new Error('relation "service_jobs" does not exist SELECT * FROM service_jobs'), { code: "42P01" });
  };
  const orig = console.warn;
  console.warn = function () {};
  try {
    const res = await GET(req("http://local.test/api/service/jobs"));
    const body = await res.json();
    assert.equal(res.status, 503);
    assert.equal(body.error, SERVICE_SETUP_COPY);
    assert.equal(body.code, SERVICE_SETUP_CODE);
    const text = JSON.stringify(body);
    assert.equal(text.indexOf("does not exist") < 0, true);
    assert.equal(text.indexOf("SELECT") < 0, true);
    assert.equal(text.indexOf("service_jobs") < 0, true);
  } finally {
    console.warn = orig;
  }
});

test("jobs POST 201", async function () {
  authBox.current = { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" };
  createBox.impl = async function () {
    return { job: { job: { id: "j1", number: 1001 } }, overlaps: [] };
  };
  const res = await POST(
    req("http://local.test/api/service/jobs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ customerId: TENANT, locationId: TENANT, jobType: "Repair" }),
    })
  );
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.job.job.number, 1001);
});
