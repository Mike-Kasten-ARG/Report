import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";

const THEME_SETUP_PUBLIC =
  "Color scheme preferences aren't available yet. An administrator needs to finish setup.";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const TENANT = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";

const throwBox: { err: Error } = { err: new Error(SENTINEL) };

mock.module(new URL("../../lib/theme/store.ts", import.meta.url).href, {
  namedExports: {
    ensureThemeSchema: async function () {},
    loadUserThemeId: async function () {
      throw throwBox.err;
    },
    saveUserThemeId: async function () {
      throw throwBox.err;
    },
    themeDbSetupError: function () {
      return "TODO(backend): unused";
    },
    THEME_SETUP_PUBLIC: THEME_SETUP_PUBLIC,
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

test("theme GET SQL sentinel stays out of the 200 dbError body", async function () {
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./theme/route.ts");
    const res = await GET();
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 200);
    assert.equal(body.dbError, THEME_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("SELECT") < 0, true);
  } finally {
    console.error = original;
  }
});
