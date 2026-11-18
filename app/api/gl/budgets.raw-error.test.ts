import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";
import { setTenantScopeReadersForTests } from "../../lib/tenant-scope";
import { clientError } from "../../lib/http/clientError";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../lib/http/internalError";
import { parseYearMonth } from "../../lib/parseYearMonth";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const REGEX_WORD = "customerId amount required";
const BUDGET_SETUP_USER = "Budgets aren't available yet. An administrator needs to finish setup.";
const CPG_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };

const throwBox: { err: Error } = { err: new Error(SENTINEL) };

mock.module(new URL("../../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      function sql() {
        return Promise.resolve([]);
      }
      return sql;
    },
    parseYearMonth: parseYearMonth,
  },
});

mock.module(new URL("../../lib/glBudget/store.ts", import.meta.url).href, {
  namedExports: {
    createGlBudget: async function () {
      throw throwBox.err;
    },
    listGlBudgets: async function () {
      throw throwBox.err;
    },
    loadBudgetScopeCatalog: async function () {
      return { branches: [], depts: [], accounts: [] };
    },
    setListGlBudgetsForTests: function () {},
    setListGlBudgetLinesForTests: function () {},
  },
});

function authAs() {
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
    return {
      user: {
        userId: USER_ID,
        username: "pat",
        isMaster: false,
        forceDemo: false,
        tenantId: CPG_ID,
        tenantCompanyTag: "cpg",
        tenantName: "CPG",
        tenantSelection: "cpg",
        allowedTenantIds: [CPG_ID],
        allowedTabs: null,
        allowedProducts: ["bi"],
        userType: "tenant_admin",
        slsmanCodes: [],
        salesmanScope: { mode: "unrestricted", userType: "tenant_admin", assignedCodes: [] },
      },
    };
  });
}

afterEach(function () {
  setSessionAuthForTests(null);
  setTenantScopeReadersForTests(null);
  throwBox.err = new Error(SENTINEL);
});

test("gl/budgets GET SQL sentinel stays out of the 200 dbError body", async function () {
  throwBox.err = new Error("TODO(backend): create public.gl_budget. " + SENTINEL);
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./budgets/route.ts");
    const res = await GET(new Request("http://local.test/api/gl/budgets?tenant=cpg"));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 200);
    assert.equal(body.dbError, BUDGET_SETUP_USER);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});

test("gl/budgets POST regex-word raw DB error is 500 not 400", async function () {
  throwBox.err = new Error(REGEX_WORD);
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { POST } = await import("./budgets/route.ts");
    const res = await POST(
      new Request("http://local.test/api/gl/budgets?tenant=cpg", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "FY26", fiscalYear: "2026" }),
      })
    );
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf("customerId") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("required") < 0, true);
  } finally {
    console.error = original;
  }
});

test("gl/budgets POST duplicate name is a typed ClientError 400, never 500 or owner-setup.sql", async function () {
  const copy =
    'A budget named "FY26" already exists for fiscal year 2026 (working). If this is a new version of the same budget, pick a different version kind.';
  throwBox.err = clientError(400, copy);
  authAs();
  const { POST } = await import("./budgets/route.ts");
  const res = await POST(
    new Request("http://local.test/api/gl/budgets?tenant=cpg", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "FY26", fiscalYear: "2026" }),
    })
  );
  const body = await res.json();
  const dumped = JSON.stringify(body);
  assert.equal(res.status, 400);
  assert.equal(body.error, copy);
  assert.equal(body.code == null, true);
  assert.equal(dumped.indexOf("owner-setup.sql") < 0, true);
  assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
});

test("gl/budgets POST still returns curated 400 for Budget name is required", async function () {
  throwBox.err = new Error("Budget name is required");
  authAs();
  const { POST } = await import("./budgets/route.ts");
  const res = await POST(
    new Request("http://local.test/api/gl/budgets?tenant=cpg", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fiscalYear: "2026" }),
    })
  );
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "Budget name is required");
});
