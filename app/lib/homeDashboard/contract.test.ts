import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { DASHBOARD_BUILDER_HOME_SCREEN_PATH } from "../dashboardBuilder/contract";
import { HOME_SCREEN_API_PATH, OVERVIEW_HREF } from "./landing";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("home screen lives on a new app table, never ALTER NTE_* or user-master/roles", function () {
  const sql = read("app/lib/homeDashboard/schema.sql");
  const store = read("app/lib/homeDashboard/store.ts");
  const landing = read("app/lib/homeDashboard/landing.ts");
  const api = read("app/api/dashboard-builder/home-screen/route.ts");
  const blob = [sql, store, landing, api].join("\n");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.user_home_dashboards/);
  assert.match(sql, /tenant_id uuid NOT NULL REFERENCES public\.tenants\(id\)/);
  assert.match(sql, /user_id text NOT NULL/);
  assert.match(sql, /dashboard_id uuid NOT NULL/);
  assert.match(sql, /updated_at timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(sql, /PRIMARY KEY \(tenant_id, user_id\)/);
  assert.doesNotMatch(blob, /ALTER TABLE/i);
  assert.doesNotMatch(blob, /(?:ALTER|CREATE|DROP)\s+TABLE[\s\S]{0,60}nte_/i);
  assert.doesNotMatch(blob, /membership_tab_permissions/);
  assert.doesNotMatch(blob, /crm_user_salesman/);
  assert.doesNotMatch(blob, /userMaster/);
  assert.doesNotMatch(store, /ALTER TABLE public\.mike_dashboards/i);
  assert.doesNotMatch(store, /ALTER TABLE public\.users/i);
});

test("store probes only and never CREATE TABLE; set/replace/clear stay tenant+user scoped", function () {
  const store = read("app/lib/homeDashboard/store.ts");
  const sql = read("app/lib/homeDashboard/schema.sql");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.user_home_dashboards/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.user_home_dashboards TO <DATABASE_URL_ROLE>/);
  assert.match(store, /SELECT 1 FROM public\.user_home_dashboards LIMIT 0/);
  assert.doesNotMatch(store, /CREATE TABLE IF NOT EXISTS/i);
  assert.doesNotMatch(store, /sql`[\s\S]{0,120}CREATE TABLE/i);
  assert.doesNotMatch(store, /CREATE INDEX IF NOT EXISTS/i);
  assert.match(store, /INSERT INTO public\.user_home_dashboards/);
  assert.match(store, /ON CONFLICT \(tenant_id, user_id\)/);
  assert.match(store, /DO UPDATE SET dashboard_id = EXCLUDED\.dashboard_id/);
  assert.match(store, /DELETE FROM public\.user_home_dashboards/);
  assert.match(store, /tenant_id = \$\{tenantId\}::uuid/);
  assert.match(store, /user_id = \$\{owner\}/);
  assert.match(store, /if \(!present\) return null/);
});

test("API set/replace/clear and login landing use the same home-screen path", function () {
  const api = read("app/api/dashboard-builder/home-screen/route.ts");
  const continuePage = read("app/login/continue/page.tsx");
  const selectTenant = read("app/login/select-tenant/page.tsx");
  const studio = read("app/components/dashboards/DashboardStudio.tsx");
  assert.equal(DASHBOARD_BUILDER_HOME_SCREEN_PATH, "/api/dashboard-builder/home-screen");
  assert.equal(HOME_SCREEN_API_PATH, DASHBOARD_BUILDER_HOME_SCREEN_PATH);
  assert.match(api, /export async function GET/);
  assert.match(api, /export async function PUT/);
  assert.match(api, /export async function DELETE/);
  assert.match(api, /curatedRouteErrorResponse/);
  assert.match(api, /HOME_DASHBOARD_SETUP_PUBLIC/);
  assert.match(read("app/lib/homeDashboard/store.ts"), /TODO\(backend\)/);
  assert.match(api, /setHomeDashboard/);
  assert.match(api, /clearHomeDashboard/);
  assert.match(read("app/lib/homeDashboard/store.ts"), /if \(!present\) throw new Error\(homeDashboardDbSetupError\(\)\)/);
  assert.match(api, /requireApiSessionTab\(MIKES_BUILDER_TAB_ID\)/);
  assert.match(api, /getDashboard/);
  assert.match(api, /layout\.archived/);
  assert.match(read("app/lib/homeDashboard/resolve.ts"), /decidePostLoginLanding/);
  assert.match(continuePage, /resolvePostLoginPath/);
  assert.match(selectTenant, /HOME_SCREEN_API_PATH/);
  assert.match(selectTenant, /landingHrefFromHomeScreenPayload/);
  assert.match(studio, /Set as Home Screen/);
  assert.match(studio, /Clear home screen/);
  assert.match(studio, /Home Screen/);
});

test("post-login landing is continue + tenant pick only; Home nav still opens overview", function () {
  const continuePage = read("app/login/continue/page.tsx");
  const selectTenant = read("app/login/select-tenant/page.tsx");
  const homePage = read("app/page.tsx");
  const sidebar = read("app/components/Sidebar.tsx");
  const middleware = read("middleware.ts");
  assert.match(continuePage, /loginContinueGate/);
  assert.match(continuePage, /resolvePostLoginPath/);
  assert.match(selectTenant, /router\.replace\(withCurrentYearFilter\(href\)\)/);
  assert.match(selectTenant, /!pending/);
  assert.match(selectTenant, /!data\.user\.isMaster/);
  assert.match(selectTenant, /router\.replace\(withCurrentYearFilter\("\/"\)\)/);
  assert.match(middleware, /\/login\/select-tenant"\) \|\| path\.startsWith\("\/login\/continue"\)/);
  assert.doesNotMatch(middleware, /\/login\/continue[\s\S]{0,80}redirectTo\(req, "\/"\)/);
  assert.doesNotMatch(homePage, /resolvePostLogin/);
  assert.doesNotMatch(homePage, /home-screen/);
  assert.match(sidebar, /href=\{buildHref\("\/"\)\}/);
  assert.match(sidebar, /<span className="flex-1 text-left">Home<\/span>/);
  assert.match(sidebar, /Icon name="home"/);
  assert.match(middleware, /\/login\/continue/);
  assert.match(middleware, /loginGateRedirect/);
  assert.doesNotMatch(middleware, /\/login\/continue[\s\S]{0,80}redirectTo\(req, "\/"\)/);
  assert.equal(OVERVIEW_HREF, "/");
});

test("forceDemo login path still signs in through /login/continue", function () {
  const loginAction = read("app/login/actions.ts");
  const demoLogin = read("app/lib/auth/demoLogin.ts");
  const auth = read("auth.ts");
  const continuePage = read("app/login/continue/page.tsx");
  assert.match(loginAction, /redirectTo: "\/login\/continue"/);
  assert.match(demoLogin, /export const DEMO_FORCE_DEMO_FIELD = "forceDemo"/);
  assert.match(auth, /forceDemo/);
  assert.match(continuePage, /redirect\("\/login"\)/);
  assert.match(continuePage, /loginContinueGate/);
  assert.match(continuePage, /redirect\(gate\)/);
  assert.doesNotMatch(loginAction, /home-screen/);
  assert.doesNotMatch(demoLogin, /user_home_dashboards/);
});
