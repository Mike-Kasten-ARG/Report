import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";

const ACTOR_ADMIN = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const TARGET_USER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const TENANT_A = "11111111-1111-1111-1111-111111111111";
const TENANT_B = "22222222-2222-2222-2222-222222222222";

type GateOk = { ok: true; userId: string; username: string; tenant: { tenantId: string; isMaster: boolean } | null };
let gateResult: GateOk = {
  ok: true,
  userId: "master-1",
  username: "master",
  tenant: null,
};

const membershipByUser: Record<string, string> = {};

function createSql() {
  const sql = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    if (/FROM\s+public\.memberships m/i.test(text) && /INNER JOIN\s+public\.tenants/i.test(text)) {
      const uid = String(values[0] || "");
      const tenantId = membershipByUser[uid];
      if (!tenantId) return Promise.resolve([]);
      return Promise.resolve([
        { id: tenantId, name: "Tenant", company_tag: "ex", active: true, role: "admin" },
      ]);
    }
    return Promise.resolve([]);
  };
  return sql;
}

mock.module(new URL("../../../lib/auth/askMikeAdminGate.ts", import.meta.url).href, {
  namedExports: {
    requireAskMikeAdminApi: async function () {
      return gateResult;
    },
  },
});

mock.module(new URL("../../../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
  },
});

let PATCH: typeof import("./[id]/route").PATCH;
let POST: typeof import("./route").POST;

before(async function () {
  ({ PATCH } = await import("./[id]/route"));
  ({ POST } = await import("./route"));
});

afterEach(function () {
  setSessionAuthForTests(null);
  gateResult = { ok: true, userId: "master-1", username: "master", tenant: null };
  Object.keys(membershipByUser).forEach(function (key) {
    delete membershipByUser[key];
  });
});

function jsonRequest(url: string, method: string, body: unknown) {
  return new Request(url, {
    method: method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("PATCH /api/admin/users/:id rejects an invalid email with 400", async function () {
  setSessionAuthForTests(async function () {
    return { user: { userId: "master-1", username: "master", isMaster: true } };
  });
  const res = await PATCH(jsonRequest("http://local.test/api/admin/users/" + TARGET_USER, "PATCH", { email: "not-an-email" }), {
    params: { id: TARGET_USER },
  });
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.error, "Invalid email");
});

test("POST /api/admin/users rejects an invalid email with 400", async function () {
  setSessionAuthForTests(async function () {
    return { user: { userId: "master-1", username: "master", isMaster: true } };
  });
  const res = await POST(
    jsonRequest("http://local.test/api/admin/users", "POST", {
      username: "pat",
      password: "secret",
      email: "missing-at.example.com",
    })
  );
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.error, "Invalid email");
});

test("tenant admin setting email for a user outside its tenant is 403", async function () {
  gateResult = {
    ok: true,
    userId: ACTOR_ADMIN,
    username: "admin",
    tenant: { tenantId: TENANT_A, isMaster: false },
  };
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: ACTOR_ADMIN,
        username: "admin",
        isMaster: false,
        tenantId: TENANT_A,
        tenantCompanyTag: "ex",
      },
    };
  });
  membershipByUser[ACTOR_ADMIN] = TENANT_A;
  membershipByUser[TARGET_USER] = TENANT_B;
  const res = await PATCH(
    jsonRequest("http://local.test/api/admin/users/" + TARGET_USER, "PATCH", { email: "pat@example.com" }),
    { params: { id: TARGET_USER } }
  );
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.equal(data.error, "Forbidden");
});
