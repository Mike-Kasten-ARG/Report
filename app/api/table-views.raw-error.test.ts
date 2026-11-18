import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { setSessionAuthForTests } from "../lib/auth/sessionTenant";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../lib/http/internalError";
const SAVED_VIEWS_SETUP_PUBLIC = "Saved views aren't available yet. An administrator needs to finish setup.";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const REGEX_WORD = "customerId amount required";
const TENANT = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";

const throwBox: { err: Error } = { err: new Error(SENTINEL) };

mock.module(new URL("../lib/savedViews/store.ts", import.meta.url).href, {
  namedExports: {
    TABLE_VIEW_LIST_MAX: 12,
    ensureSavedViewsSchema: async function () {},
    listSavedViews: async function () {
      throw throwBox.err;
    },
    listSavedViewsForOwner: async function () {
      throw throwBox.err;
    },
    upsertSavedView: async function () {
      throw throwBox.err;
    },
    importSavedViews: async function () {
      throw throwBox.err;
    },
    getSavedView: async function () {
      throw throwBox.err;
    },
    deleteSavedView: async function () {
      throw throwBox.err;
    },
    updateSavedView: async function () {
      throw throwBox.err;
    },
    savedViewsDbSetupError: function () {
      return "TODO(backend): unused";
    },
    SAVED_VIEWS_SETUP_PUBLIC: SAVED_VIEWS_SETUP_PUBLIC,
    payloadFromRow: function (row: unknown) {
      return row;
    },
  },
});

function authAs() {
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: USER,
        username: "pat",
        isMaster: false,
        forceDemo: false,
        tenantId: TENANT,
        tenantCompanyTag: "cpg",
        tenantName: "CPG",
        allowedTenantIds: [TENANT],
        allowedTabs: null,
        allowedProducts: ["bi"],
        userType: "tenant_admin",
        slsmanCodes: [],
      },
    };
  });
}

afterEach(function () {
  setSessionAuthForTests(null);
  throwBox.err = new Error(SENTINEL);
});

test("table-views GET SQL sentinel never appears in the body", async function () {
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./table-views/route.ts");
    const res = await GET(new Request("http://local.test/api/table-views?viewId=v1"));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
  } finally {
    console.error = original;
  }
});

test("table-views POST regex-word raw DB error is 500 not 400", async function () {
  throwBox.err = new Error(REGEX_WORD);
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { POST } = await import("./table-views/route.ts");
    const res = await POST(
      new Request("http://local.test/api/table-views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewId: "v1", name: "Mine" }),
      })
    );
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(JSON.stringify(body).indexOf("customerId") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("required") < 0, true);
  } finally {
    console.error = original;
  }
});

test("table-views GET still returns curated 400 for viewId is required", async function () {
  authAs();
  const { GET } = await import("./table-views/route.ts");
  const res = await GET(new Request("http://local.test/api/table-views"));
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "viewId is required");
});

test("saved-views GET setup throw is 503 curated copy without sentinel", async function () {
  throwBox.err = new Error("TODO(backend): create public.mike_table_views. " + SENTINEL);
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./dashboard-builder/saved-views/route.ts");
    const res = await GET(new Request("http://local.test/api/dashboard-builder/saved-views"));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 503);
    assert.equal(body.error, SAVED_VIEWS_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});
