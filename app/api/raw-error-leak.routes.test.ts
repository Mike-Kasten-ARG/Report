/**
 * Representative swept routes: a thrown SQL/stack sentinel must not appear
 * in the JSON body.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../lib/http/internalError";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const LEAK = "relation public.nte_invoice_h does not exist LEAK-SQL-STACK at Object.query";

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

mock.module(new URL("../lib/db.ts", import.meta.url).href, {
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

let setTenantScopeReadersForTests: typeof import("../lib/tenant-scope").setTenantScopeReadersForTests;
let setSessionAuthForTests: typeof import("../lib/auth/sessionTenant").setSessionAuthForTests;
let resetRequestTenantScopeForTests: typeof import("../lib/auth/tenantRequestScope").resetRequestTenantScopeForTests;
let salesGet: (request: Request) => Promise<Response>;
let kpisGet: (request: Request) => Promise<Response>;
let productsGet: (request: Request) => Promise<Response>;
let topCustomersGet: (request: Request) => Promise<Response>;

before(async function () {
  const scopeMod = await import("../lib/tenant-scope");
  const sessionMod = await import("../lib/auth/sessionTenant");
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  resetRequestTenantScopeForTests = (await import("../lib/auth/tenantRequestScope")).resetRequestTenantScopeForTests;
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
  salesGet = (await import("./sales/route")).GET as (request: Request) => Promise<Response>;
  kpisGet = (await import("./kpis/route")).GET as (request: Request) => Promise<Response>;
  productsGet = (await import("./products/route")).GET as (request: Request) => Promise<Response>;
  topCustomersGet = (await import("./top-customers/route")).GET as (request: Request) => Promise<Response>;
});

afterEach(function () {
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

after(function () {
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
  if (setSessionAuthForTests) setSessionAuthForTests(null);
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

async function assertNoLeak(res: Response, label: string) {
  const body = await res.json().catch(function () {
    return {};
  });
  const dumped = JSON.stringify(body);
  assert.equal(res.status, 500, label + " status " + res.status + " body " + dumped);
  assert.equal(body.error, INTERNAL_ERROR_MESSAGE, label + " error " + dumped);
  assert.equal(body.code, INTERNAL_ERROR_CODE, label + " code " + dumped);
  assert.equal(dumped.indexOf(LEAK) < 0, true, label + " leaked SQL in " + dumped);
  assert.equal(dumped.indexOf("nte_invoice_h") < 0, true, label + " leaked relation in " + dumped);
  assert.equal(dumped.indexOf("Object.query") < 0, true, label + " leaked stack in " + dumped);
}

const ROUTES: { label: string; get: () => (request: Request) => Promise<Response>; url: string }[] = [
  { label: "sales", get: function () { return salesGet; }, url: "http://local.test/api/sales?year=2026&month=9" },
  { label: "kpis", get: function () { return kpisGet; }, url: "http://local.test/api/kpis?year=2026&month=9" },
  { label: "products", get: function () { return productsGet; }, url: "http://local.test/api/products" },
  { label: "top-customers", get: function () { return topCustomersGet; }, url: "http://local.test/api/top-customers" },
];

for (let i = 0; i < ROUTES.length; i++) {
  const spec = ROUTES[i];
  test(spec.label + " generic throw is 500 without the SQL/stack sentinel", async function () {
    const original = console.error;
    console.error = function () {};
    try {
      const res = await spec.get()(new Request(spec.url));
      await assertNoLeak(res, spec.label);
    } finally {
      console.error = original;
    }
  });
}
