import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const HOME_DASHBOARD_SETUP_PUBLIC =
  "Home screen preference isn't available yet. An administrator needs to finish setup.";
const TENANT = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";
const DASH = "33333333-3333-3333-3333-333333333333";

const throwBox: { err: Error } = {
  err: new Error("TODO(backend): create public.user_home_dashboards. " + SENTINEL),
};

mock.module(new URL("../../lib/homeDashboard/store.ts", import.meta.url).href, {
  namedExports: {
    HOME_DASHBOARD_SETUP_PUBLIC: HOME_DASHBOARD_SETUP_PUBLIC,
    homeDashboardDbSetupError: function () {
      return "TODO(backend): unused";
    },
    probeHomeDashboardSchema: async function () {
      return false;
    },
    getHomeDashboardId: async function () {
      throw throwBox.err;
    },
    getHomeDashboardIdSafe: async function () {
      return null;
    },
    getHomeDashboardPref: async function () {
      throw throwBox.err;
    },
    setHomeDashboard: async function () {
      throw throwBox.err;
    },
    clearHomeDashboard: async function () {
      throw throwBox.err;
    },
    clearHomeDashboardSafe: async function () {},
  },
});

mock.module(new URL("../../lib/dashboards/schema.ts", import.meta.url).href, {
  namedExports: {
    listDashboards: async function () {
      return [];
    },
    getDashboard: async function () {
      return { id: DASH, layout: { archived: false } };
    },
    createDashboard: async function () {
      return { id: DASH, layout: { archived: false } };
    },
    updateDashboard: async function () {
      return { id: DASH, layout: { archived: false } };
    },
    deleteDashboard: async function () {},
    ensureDashboardsSchema: async function () {},
    dashboardsDbSetupError: function () {
      return "TODO(backend): unused";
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
  throwBox.err = new Error("TODO(backend): create public.user_home_dashboards. " + SENTINEL);
});

test("home-screen PUT SQL sentinel is 503 curated copy", async function () {
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { PUT } = await import("./home-screen/route.ts");
    const res = await PUT(
      new Request("http://local.test/api/dashboard-builder/home-screen", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dashboardId: DASH }),
      })
    );
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 503);
    assert.equal(body.error, HOME_DASHBOARD_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});
