import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";

const TENANT = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const authBox: { current: unknown } = {
  current: {
    ok: true,
    tenantId: TENANT,
    username: "tech",
    userId: "u",
    isMaster: false,
    techId: "11111111-1111-4111-8111-111111111111",
    serviceRole: "technician",
    tenantName: "Shop",
  },
};

const optionsBox: { impl: (tenantId: string, actor: { serviceRole: string; isMaster: boolean }) => Promise<unknown> } = {
  impl: async function (_tenantId, actor) {
    if (!actor.isMaster && actor.serviceRole === "technician") {
      return {
        customers: [],
        technicians: [{ id: "t1", name: "Tech A" }],
        settings: { timezone: "America/New_York" },
        self: actor,
      };
    }
    return {
      customers: [{ id: "c1", name: "Ada", phone: "555-0100", locations: [] }],
      technicians: [],
      settings: { timezone: "America/New_York" },
      self: actor,
    };
  },
};

mock.module(new URL("../../../../lib/service/auth.ts", import.meta.url).href, {
  namedExports: {
    requireServiceTenant: async function () {
      return authBox.current;
    },
  },
});

mock.module(new URL("../../../../lib/service/jobsStore.ts", import.meta.url).href, {
  namedExports: {
    loadFormOptions: function (tenantId: string, actor: { serviceRole: string; isMaster: boolean }) {
      return optionsBox.impl(tenantId, actor);
    },
    actorFromAuth: function (auth: unknown) {
      return auth;
    },
  },
});

mock.module(new URL("../../../../lib/demo/session.ts", import.meta.url).href, {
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

test("form-options 200 for technician has no customers and no phones", async function () {
  const res = await GET(new Request("http://local.test/api/service/jobs/form-options"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.customers.length, 0);
  assert.equal(JSON.stringify(body).indexOf("555-0100") < 0, true);
  assert.equal(JSON.stringify(body).toLowerCase().indexOf("phone") < 0, true);
});
