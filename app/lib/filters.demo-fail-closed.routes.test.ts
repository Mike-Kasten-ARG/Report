/**
 * Demo overlay must fail closed on /api/filters: a generic overlay throw
 * must not return raw CPG salesman names, branches, product lines, or price groups.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "./parseYearMonth";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };

const REAL_SALESMAN = "CPG Forty Four";
const REAL_BRANCH = "West CPG Branch";
const REAL_LINE = "CPG Fasteners Line";
const REAL_PRICE = "CPG Price Group 9";
const FIXTURE_LEAKS = [REAL_SALESMAN, REAL_BRANCH, REAL_LINE, REAL_PRICE, "44"];

function createFilterSql() {
  function sql(strings: TemplateStringsArray | string, ..._values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    if (/slmn_name_full/i.test(text) && /slsman/i.test(text)) {
      return Promise.resolve([{ tenant_tag: "cpg", value: "44", label: REAL_SALESMAN }]);
    }
    if (/"PROD\.LINE"|PROD\.LINE/i.test(text)) {
      return Promise.resolve([{ label: REAL_LINE }]);
    }
    if (/"PRICE\.GROUP"|PRICE\.GROUP/i.test(text)) {
      return Promise.resolve([{ label: REAL_PRICE }]);
    }
    if (/h\.branch/i.test(text) || /\bas branch\b/i.test(text)) {
      return Promise.resolve([{ branch: REAL_BRANCH }]);
    }
    return Promise.resolve([]);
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
      return createFilterSql();
    },
    parseYearMonth: parseYearMonth,
  },
});

mock.module(new URL("./demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function () {
      throw new Error("overlay boom");
    },
    demoPayload: async function (data: unknown) {
      throw new Error("overlay boom");
    },
    sessionDemoEnabled: async function () {
      return true;
    },
    sessionDemoCompanyTag: async function () {
      return "cpg";
    },
    warmDemoIdentityCandidates: async function () {},
    demoEnabledFromUser: function () {
      return true;
    },
  },
});

const sessionBox: { current: { user: Record<string, unknown> } } = {
  current: {
    user: {
      userId: USER_ID,
      username: "Demo",
      isMaster: false,
      forceDemo: true,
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
let filtersGet: (request: Request) => Promise<Response>;

before(async function () {
  const scopeMod = await import("./tenant-scope");
  const sessionMod = await import("./auth/sessionTenant");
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
    salesmanCatalog: async function () {
      return [{ slsman: "44", name: REAL_SALESMAN, tenantTag: "cpg" }];
    },
  });
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  filtersGet = (await import("../api/filters/route.ts")).GET as (request: Request) => Promise<Response>;
});

afterEach(function () {
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

after(function () {
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
  if (setSessionAuthForTests) setSessionAuthForTests(null);
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

test("Demo /api/filters overlay generic Error returns empty lists, not real CPG chrome", async function () {
  const res = await filtersGet(new Request("http://local.test/api/filters?year=2026&month=9"));
  const body = await res.json().catch(function () {
    return {};
  });
  assert.notEqual(res.status, 500, String(body.error || res.status));
  assert.equal(res.status, 200, String(body.error || res.status));
  const dumped = JSON.stringify(body);
  for (let i = 0; i < FIXTURE_LEAKS.length; i++) {
    assert.equal(
      dumped.indexOf(FIXTURE_LEAKS[i]) < 0,
      true,
      "Demo overlay throw leaked " + FIXTURE_LEAKS[i] + " in " + dumped
    );
  }
  assert.deepEqual(body.salesmen || [], []);
  assert.deepEqual(body.salesmanOptions || [], []);
  assert.deepEqual(body.branches || [], []);
  assert.deepEqual(body.productLines || [], []);
  assert.deepEqual(body.priceGroups || [], []);
  assert.deepEqual(body.salesmanAssignedCodes || [], []);
});
