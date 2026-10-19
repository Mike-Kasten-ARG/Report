/**
 * Non-Demo /api/filters must not leak a generic throw's message in the 500 body.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "./parseYearMonth";
import { TENANT_NOT_IN_MEMBERSHIPS } from "./tenantScopeConstants";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const LEAK = "secret leak CPG-44-internal";

function throwingSql() {
  function sql(_strings: TemplateStringsArray | string, ..._values: unknown[]) {
    return Promise.reject(new Error(LEAK));
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

mock.module(new URL("../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return sessionBox.current;
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return throwingSql();
    },
    parseYearMonth: parseYearMonth,
  },
});

const sessionBox: { current: { user: Record<string, unknown> } } = {
  current: {
    user: {
      userId: USER_ID,
      username: "pat",
      isMaster: false,
      forceDemo: false,
      tenantId: CPG_ID,
      tenantCompanyTag: "cpg",
      tenantName: "CPG",
      tenantSelection: CPG_ID,
      allowedTenantIds: [CPG_ID],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  },
};

let setTenantScopeReadersForTests: typeof import("./tenant-scope").setTenantScopeReadersForTests;
let setSessionAuthForTests: typeof import("./auth/sessionTenant").setSessionAuthForTests;
let resetRequestTenantScopeForTests: typeof import("./auth/tenantRequestScope").resetRequestTenantScopeForTests;
let TenantAuthError: typeof import("./auth/sessionTenant").TenantAuthError;
let filtersGet: (request: Request) => Promise<Response>;

before(async function () {
  const scopeMod = await import("./tenant-scope");
  const sessionMod = await import("./auth/sessionTenant");
  TenantAuthError = sessionMod.TenantAuthError;
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  resetRequestTenantScopeForTests = (await import("./auth/tenantRequestScope")).resetRequestTenantScopeForTests;
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG];
    },
    salesmanScopes: async function () {
      return [];
    },
    productAccess: async function () {
      return ["bi"];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  filtersGet = (await import("../api/filters/route.ts")).GET as (request: Request) => Promise<Response>;
});

afterEach(function () {
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG];
    },
    salesmanScopes: async function () {
      return [];
    },
    productAccess: async function () {
      return ["bi"];
    },
    scopeReadable: async function () {
      return true;
    },
  });
});

after(function () {
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
  if (setSessionAuthForTests) setSessionAuthForTests(null);
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

test("non-Demo /api/filters generic throw is 500 without the error text", async function () {
  const res = await filtersGet(new Request("http://local.test/api/filters?year=2026&month=9"));
  const body = await res.json().catch(function () {
    return {};
  });
  const dumped = JSON.stringify(body);
  assert.equal(res.status, 500);
  assert.equal(body.error, "Failed to load filters");
  assert.equal(dumped.indexOf(LEAK) < 0, true, "500 body leaked " + LEAK + " in " + dumped);
});

test("TenantAuthError still returns its status and safe message", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      throw new TenantAuthError(403, TENANT_NOT_IN_MEMBERSHIPS);
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const res = await filtersGet(new Request("http://local.test/api/filters?tenant=yb"));
  const body = await res.json().catch(function () {
    return {};
  });
  assert.equal(res.status, 403);
  assert.equal(body.error, TENANT_NOT_IN_MEMBERSHIPS);
});
