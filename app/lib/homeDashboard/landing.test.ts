import test from "node:test";
import assert from "node:assert/strict";
import { MIKES_BUILDER_TAB_ID } from "../nav/tabs";
import {
  HOME_DASHBOARD_PATH_PREFIX,
  OVERVIEW_HREF,
  canOpenHomeBuilder,
  decidePostLoginLanding,
  homeDashboardHref,
  landingHrefFromHomeScreenPayload,
  loginContinueGate,
  resolveHomeLanding,
  type HomeDashboardCandidate,
  type HomeLandingDeps,
} from "./landing";

const TENANT = "11111111-1111-4111-8111-111111111111";
const USER = "user-1";
const DASH_A = "22222222-2222-4222-8222-222222222222";
const DASH_B = "33333333-3333-4333-8333-333333333333";

function memoryHome(initial?: Record<string, string>) {
  const rows = new Map<string, string>();
  const dashboards = new Map<string, HomeDashboardCandidate>();
  const keys = initial ? Object.keys(initial) : [];
  for (let i = 0; i < keys.length; i++) rows.set(keys[i], initial![keys[i]]);
  const key = function (tenantId: string, userId: string) {
    return tenantId + "|" + userId;
  };
  return {
    rows: rows,
    dashboards: dashboards,
    set: function (tenantId: string, userId: string, dashboardId: string) {
      rows.set(key(tenantId, userId), dashboardId);
    },
    clear: function (tenantId: string, userId: string) {
      rows.delete(key(tenantId, userId));
    },
    get: function (tenantId: string, userId: string) {
      return rows.get(key(tenantId, userId)) || null;
    },
    deps: function (): HomeLandingDeps {
      return {
        loadHomeDashboardId: async function (tenantId, userId) {
          return rows.get(key(tenantId, userId)) || null;
        },
        loadDashboard: async function (_tenantId, id) {
          return dashboards.get(id) || null;
        },
        clearStale: async function (tenantId, userId) {
          rows.delete(key(tenantId, userId));
        },
      };
    },
  };
}

test("resolveHomeLanding with no setting lands on overview", function () {
  assert.deepEqual(resolveHomeLanding({ dashboardId: null, dashboard: null, canOpenBuilder: true }), {
    href: OVERVIEW_HREF,
    dashboardId: null,
    stale: false,
  });
});

test("resolveHomeLanding with a usable dashboard lands on that dashboard", function () {
  assert.deepEqual(
    resolveHomeLanding({
      dashboardId: DASH_A,
      dashboard: { id: DASH_A },
      canOpenBuilder: true,
    }),
    { href: homeDashboardHref(DASH_A), dashboardId: DASH_A, stale: false }
  );
});

test("resolveHomeLanding treats deleted, archived, and inaccessible dashboards as stale", function () {
  assert.equal(
    resolveHomeLanding({ dashboardId: DASH_A, dashboard: null, canOpenBuilder: true }).stale,
    true
  );
  assert.equal(
    resolveHomeLanding({
      dashboardId: DASH_A,
      dashboard: { id: DASH_A, archived: true },
      canOpenBuilder: true,
    }).href,
    OVERVIEW_HREF
  );
  assert.equal(
    resolveHomeLanding({
      dashboardId: DASH_A,
      dashboard: { id: DASH_B },
      canOpenBuilder: true,
    }).stale,
    true
  );
});

test("missing builder tab ignores a setting without marking it stale", function () {
  const decided = resolveHomeLanding({
    dashboardId: DASH_A,
    dashboard: { id: DASH_A },
    canOpenBuilder: false,
  });
  assert.equal(decided.href, OVERVIEW_HREF);
  assert.equal(decided.stale, false);
  assert.equal(decided.dashboardId, DASH_A);
});

test("set, replace, and clear update the one home screen per user+tenant", async function () {
  const mem = memoryHome();
  mem.dashboards.set(DASH_A, { id: DASH_A });
  mem.dashboards.set(DASH_B, { id: DASH_B });

  mem.set(TENANT, USER, DASH_A);
  let decided = await decidePostLoginLanding(
    { tenantId: TENANT, userId: USER, isMaster: true },
    mem.deps()
  );
  assert.equal(decided.href, HOME_DASHBOARD_PATH_PREFIX + DASH_A);

  mem.set(TENANT, USER, DASH_B);
  decided = await decidePostLoginLanding({ tenantId: TENANT, userId: USER, isMaster: true }, mem.deps());
  assert.equal(decided.href, HOME_DASHBOARD_PATH_PREFIX + DASH_B);
  assert.equal(mem.get(TENANT, USER), DASH_B);

  mem.clear(TENANT, USER);
  decided = await decidePostLoginLanding({ tenantId: TENANT, userId: USER, isMaster: true }, mem.deps());
  assert.equal(decided.href, OVERVIEW_HREF);
  assert.equal(mem.get(TENANT, USER), null);
});

test("missing or unreadable home-screen store degrades to overview", async function () {
  const decided = await decidePostLoginLanding(
    { tenantId: TENANT, userId: USER, isMaster: true },
    {
      loadHomeDashboardId: async function () {
        throw new Error("TODO(backend): create public.user_home_dashboards");
      },
      loadDashboard: async function () {
        return null;
      },
      clearStale: async function () {
        throw new Error("should not clear when load failed");
      },
    }
  );
  assert.equal(decided.href, OVERVIEW_HREF);
  assert.equal(decided.stale, false);
});

test("login redirect without a setting stays on overview", async function () {
  const mem = memoryHome();
  const decided = await decidePostLoginLanding(
    { tenantId: TENANT, userId: USER, allowedTabs: [MIKES_BUILDER_TAB_ID] },
    mem.deps()
  );
  assert.equal(decided.href, OVERVIEW_HREF);
  assert.equal(decided.stale, false);
});

test("login redirect with a setting opens that custom dashboard", async function () {
  const mem = memoryHome();
  mem.dashboards.set(DASH_A, { id: DASH_A });
  mem.set(TENANT, USER, DASH_A);
  const decided = await decidePostLoginLanding(
    { tenantId: TENANT, userId: USER, allowedTabs: null },
    mem.deps()
  );
  assert.equal(decided.href, "/mikes-builder/dashboards/" + DASH_A);
});

test("deleted or inaccessible home dashboard falls back to overview and clears the stale row", async function () {
  const mem = memoryHome();
  mem.set(TENANT, USER, DASH_A);
  const deleted = await decidePostLoginLanding({ tenantId: TENANT, userId: USER, isMaster: true }, mem.deps());
  assert.equal(deleted.href, OVERVIEW_HREF);
  assert.equal(deleted.stale, true);
  assert.equal(mem.get(TENANT, USER), null);

  mem.set(TENANT, USER, DASH_A);
  mem.dashboards.set(DASH_A, { id: DASH_A, archived: true });
  const archived = await decidePostLoginLanding({ tenantId: TENANT, userId: USER, isMaster: true }, mem.deps());
  assert.equal(archived.href, OVERVIEW_HREF);
  assert.equal(mem.get(TENANT, USER), null);
});

test("forceDemo / explore sessions (null allowedTabs) can still land on a home dashboard", async function () {
  const mem = memoryHome();
  mem.dashboards.set(DASH_A, { id: DASH_A });
  mem.set(TENANT, USER, DASH_A);
  assert.equal(canOpenHomeBuilder({ isMaster: false, allowedTabs: null }), true);
  const decided = await decidePostLoginLanding(
    { tenantId: TENANT, userId: USER, isMaster: false, allowedTabs: null },
    mem.deps()
  );
  assert.equal(decided.href, homeDashboardHref(DASH_A));
});

test("login/continue with no tenant goes to select-tenant and does not loop", function () {
  assert.equal(loginContinueGate(null), "/login");
  assert.equal(loginContinueGate({ userId: "u1" }), "/login/select-tenant");
  assert.equal(loginContinueGate({ userId: "u1", tenantId: "" }), "/login/select-tenant");
  assert.equal(loginContinueGate({ userId: "u1", tenantId: TENANT }), null);
  assert.equal(loginContinueGate({ userId: "u1", tenantSelection: "all" }), null);
  assert.notEqual(loginContinueGate({ userId: "u1" }), "/login/continue");
});

test("landingHrefFromHomeScreenPayload rejects open redirects", function () {
  assert.equal(landingHrefFromHomeScreenPayload({ href: "/" }), "/");
  assert.equal(landingHrefFromHomeScreenPayload({ href: homeDashboardHref(DASH_A) }), homeDashboardHref(DASH_A));
  assert.equal(landingHrefFromHomeScreenPayload({ href: "https://evil.example/" + DASH_A }), "/");
  assert.equal(landingHrefFromHomeScreenPayload({ href: "/mikes-builder/dashboards/not-a-uuid" }), "/");
  assert.equal(landingHrefFromHomeScreenPayload(null), "/");
});
