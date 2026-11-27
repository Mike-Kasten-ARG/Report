import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_CODE } from "../../../lib/tenantScopeConstants";
import { SERVICE_SETUP_CODE, SERVICE_SETUP_COPY } from "../../../lib/service/db";
import { TECH_FORBIDDEN } from "../../../lib/service/jobsModel";

const TENANT = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const authBox: { current: unknown } = {
  current: { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" },
};
const boardBox: { impl: () => Promise<unknown> } = {
  impl: async function () {
    return { date: "2026-11-27", timezone: "America/New_York", technicians: [], jobs: [], unassigned: [], overlaps: [] };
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
    loadBoard: function () {
      return boardBox.impl();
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

before(async function () {
  const route = await import("./route.ts");
  GET = route.GET;
});

test("dispatch GET 200", async function () {
  authBox.current = { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" };
  const res = await GET(new Request("http://local.test/api/service/dispatch?date=2026-11-27"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.date, "2026-11-27");
  assert.ok(Array.isArray(body.jobs));
});

test("dispatch GET 403 for technician", async function () {
  authBox.current = {
    ok: true,
    tenantId: TENANT,
    username: "tech",
    userId: "u",
    isMaster: false,
    techId: TENANT,
    serviceRole: "technician",
    tenantName: "Shop",
  };
  const res = await GET(new Request("http://local.test/api/service/dispatch"));
  const body = await res.json();
  assert.equal(res.status, 403);
  assert.equal(body.error, TECH_FORBIDDEN.dispatch);
});

test("dispatch GET 400 pick one tenant", async function () {
  authBox.current = {
    ok: false,
    response: NextResponse.json({ error: PICK_ONE_TENANT, code: PICK_ONE_TENANT_CODE }, { status: 400 }),
  };
  const res = await GET(new Request("http://local.test/api/service/dispatch"));
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.code, PICK_ONE_TENANT_CODE);
});

test("dispatch GET 503 hides SQL", async function () {
  authBox.current = { ok: true, tenantId: TENANT, username: "mike", userId: "u", isMaster: true, techId: null, serviceRole: "manager", tenantName: "Shop" };
  boardBox.impl = async function () {
    throw Object.assign(new Error('relation "service_jobs" does not exist'), { code: "42P01" });
  };
  const orig = console.warn;
  console.warn = function () {};
  try {
    const res = await GET(new Request("http://local.test/api/service/dispatch"));
    const body = await res.json();
    assert.equal(res.status, 503);
    assert.equal(body.error, SERVICE_SETUP_COPY);
    assert.equal(body.code, SERVICE_SETUP_CODE);
    assert.equal(JSON.stringify(body).indexOf("does not exist") < 0, true);
  } finally {
    console.warn = orig;
    boardBox.impl = async function () {
      return { date: "2026-11-27", timezone: "America/New_York", technicians: [], jobs: [], unassigned: [], overlaps: [] };
    };
  }
});
