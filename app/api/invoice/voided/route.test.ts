/**
 * /api/invoice/voided must not leak a generic throw's message in the 500 body.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../../../lib/parseYearMonth";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../../lib/http/internalError";
import {
  FORBIDDEN_TENANT,
  PICK_ONE_TENANT,
  PICK_ONE_TENANT_CODE,
  PICK_ONE_TENANT_STATUS,
} from "../../../lib/tenantScopeConstants";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const LEAK = "relation public.nte_invoice_h does not exist LEAK-SQL-STACK";

function throwingSql() {
  function sql(_strings: TemplateStringsArray | string, ..._values: unknown[]) {
    return Promise.reject(new Error(LEAK));
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

mock.module(new URL("../../../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return sessionBox.current;
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

mock.module(new URL("../../../lib/db.ts", import.meta.url).href, {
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

let setTenantScopeReadersForTests: typeof import("../../../lib/tenant-scope").setTenantScopeReadersForTests;
let setSessionAuthForTests: typeof import("../../../lib/auth/sessionTenant").setSessionAuthForTests;
let resetRequestTenantScopeForTests: typeof import("../../../lib/auth/tenantRequestScope").resetRequestTenantScopeForTests;
let TenantAuthError: typeof import("../../../lib/auth/sessionTenant").TenantAuthError;
let voidedGet: (request: Request) => Promise<Response>;

before(async function () {
  const scopeMod = await import("../../../lib/tenant-scope");
  const sessionMod = await import("../../../lib/auth/sessionTenant");
  TenantAuthError = sessionMod.TenantAuthError;
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  resetRequestTenantScopeForTests = (await import("../../../lib/auth/tenantRequestScope")).resetRequestTenantScopeForTests;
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
  voidedGet = (await import("./route.ts")).GET as (request: Request) => Promise<Response>;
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

test("voided route catch uses internalErrorResponse", function () {
  const src = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
  assert.match(src, /internalErrorResponse\(error,\s*"invoice\/voided"\)/);
  assert.doesNotMatch(src, /error && error\.message/);
  assert.doesNotMatch(src, /Voided orders failed/);
});

test("non-Demo /api/invoice/voided generic throw is 500 without the error text", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    const res = await voidedGet(new Request("http://local.test/api/invoice/voided?year=2026&month=9"));
    const body = await res.json().catch(function () {
      return {};
    });
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(dumped.indexOf(LEAK) < 0, true, "500 body leaked " + LEAK + " in " + dumped);
    assert.equal(dumped.indexOf("nte_invoice_h") < 0, true);
  } finally {
    console.error = original;
  }
});

test("voided TenantAuthError still returns its status and safe message", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      throw new TenantAuthError(403, FORBIDDEN_TENANT);
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const res = await voidedGet(new Request("http://local.test/api/invoice/voided?tenant=yb"));
  const body = await res.json().catch(function () {
    return {};
  });
  assert.equal(res.status, 403);
  assert.equal(body.error, FORBIDDEN_TENANT);
});

test("voided Pick-one still returns the standard 400 body", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      throw new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT);
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  const res = await voidedGet(new Request("http://local.test/api/invoice/voided"));
  const body = await res.json().catch(function () {
    return {};
  });
  assert.equal(res.status, PICK_ONE_TENANT_STATUS);
  assert.equal(body.error, PICK_ONE_TENANT);
  assert.ok(body.code === PICK_ONE_TENANT_CODE || body.code == null);
});
