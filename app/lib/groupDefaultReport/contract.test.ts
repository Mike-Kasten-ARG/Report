import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  CLEAR_GROUP_DEFAULT_LABEL,
  DEFAULT_FOR_GROUP_LABEL,
  GROUP_DEFAULT_REPORT_API_PATH,
  SET_AS_DEFAULT_LABEL,
} from "./catalog";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("group default lives on a new app table, never ALTER NTE_* or user-master/roles", function () {
  const sql = read("app/lib/groupDefaultReport/schema.sql");
  const store = read("app/lib/groupDefaultReport/store.ts");
  const api = read("app/api/nav/group-default-report/route.ts");
  const blob = [sql, store, api].join("\n");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.user_group_default_report/);
  assert.match(sql, /user_id text NOT NULL/);
  assert.match(sql, /tenant_id uuid NOT NULL/);
  assert.match(sql, /group_key text NOT NULL/);
  assert.match(sql, /report_key text NOT NULL/);
  assert.match(sql, /created_at timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(sql, /updated_at timestamptz NOT NULL DEFAULT now\(\)/);
  assert.match(sql, /PRIMARY KEY \(user_id, tenant_id, group_key\)/);
  assert.doesNotMatch(sql, /REFERENCES/i);
  assert.doesNotMatch(blob, /ALTER TABLE/i);
  assert.doesNotMatch(blob, /(?:ALTER|CREATE|DROP)\s+TABLE[\s\S]{0,60}nte_/i);
  assert.doesNotMatch(blob, /membership_tab_permissions/);
  assert.doesNotMatch(blob, /crm_user_salesman/);
  assert.doesNotMatch(store, /ALTER TABLE public\.users/i);
});

test("store probes only and never CREATE TABLE; GRANT is authenticator", function () {
  const store = read("app/lib/groupDefaultReport/store.ts");
  const sql = read("app/lib/groupDefaultReport/schema.sql");
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.user_group_default_report TO authenticator/);
  assert.match(store, /SELECT 1 FROM public\.user_group_default_report LIMIT 0/);
  assert.doesNotMatch(store, /CREATE TABLE IF NOT EXISTS/i);
  assert.doesNotMatch(store, /sql`[\s\S]{0,120}CREATE TABLE/i);
  assert.doesNotMatch(store, /CREATE INDEX IF NOT EXISTS/i);
  assert.match(store, /INSERT INTO public\.user_group_default_report/);
  assert.match(store, /ON CONFLICT \(user_id, tenant_id, group_key\)/);
  assert.match(store, /DO UPDATE SET report_key = EXCLUDED\.report_key/);
  assert.match(store, /DELETE FROM public\.user_group_default_report/);
  assert.match(store, /if \(!present\) return null/);
});

test("API set/clear and UI copy follow the home-screen pattern", function () {
  const api = read("app/api/nav/group-default-report/route.ts");
  const control = read("app/components/GroupDefaultReportControl.tsx");
  const sidebar = read("app/components/Sidebar.tsx");
  const homePage = read("app/page.tsx");
  const homeDash = read("app/lib/homeDashboard/landing.ts");
  assert.equal(GROUP_DEFAULT_REPORT_API_PATH, "/api/nav/group-default-report");
  assert.equal(SET_AS_DEFAULT_LABEL, "Set as default for this group");
  assert.equal(DEFAULT_FOR_GROUP_LABEL, "Default for this group");
  assert.equal(CLEAR_GROUP_DEFAULT_LABEL, "Clear default");
  assert.match(api, /export async function GET/);
  assert.match(api, /export async function PUT/);
  assert.match(api, /export async function DELETE/);
  assert.match(api, /curatedRouteErrorResponse/);
  assert.match(api, /GROUP_DEFAULT_SETUP_PUBLIC/);
  assert.match(read("app/lib/groupDefaultReport/store.ts"), /TODO\(backend\)/);
  assert.match(api, /setGroupDefaultReport/);
  assert.match(api, /clearGroupDefaultReport/);
  assert.match(api, /requireApiSessionUser/);
  assert.match(api, /if \(!scoped\.tenant\)/);
  assert.match(api, /canAccessTab/);
  assert.match(api, /allowedReportsForUser/);
  assert.match(control, /SET_AS_DEFAULT_LABEL/);
  assert.match(control, /DEFAULT_FOR_GROUP_LABEL/);
  assert.match(control, /CLEAR_GROUP_DEFAULT_LABEL/);
  assert.match(control, /data-testid="group-default-report-control"/);
  assert.match(sidebar, /GROUP_DEFAULT_REPORT_API_PATH/);
  assert.match(sidebar, /groupDefaultHrefs\[dash\.id\] \|\| dash\.href/);
  assert.match(homePage, /applyGroupDefaultHrefs/);
  assert.match(homeDash, /OVERVIEW_HREF = "\/"/);
});

test("Home button and home-screen landing are unchanged", function () {
  const sidebar = read("app/components/Sidebar.tsx");
  const homePage = read("app/page.tsx");
  const homeLanding = read("app/lib/homeDashboard/landing.ts");
  assert.match(sidebar, /href=\{buildHref\("\/"\)\}/);
  assert.match(sidebar, /<span className="flex-1 text-left">Home<\/span>/);
  assert.match(sidebar, /Icon name="home"/);
  assert.doesNotMatch(homePage, /resolvePostLogin/);
  assert.doesNotMatch(homePage, /home-screen/);
  assert.doesNotMatch(homeLanding, /user_group_default_report/);
  assert.doesNotMatch(sidebar, /Set as Home Screen/);
});

test("nav config files are untouched; only Sidebar is edited among nav surfaces", function () {
  const tabs = read("app/lib/nav/tabs.ts");
  const groups = read("app/lib/nav/groups.ts");
  const home = read("app/lib/nav/home.ts");
  assert.doesNotMatch(tabs, /user_group_default_report/);
  assert.doesNotMatch(tabs, /groupDefault/);
  assert.doesNotMatch(groups, /user_group_default_report/);
  assert.doesNotMatch(groups, /groupDefault/);
  assert.doesNotMatch(home, /user_group_default_report/);
  assert.doesNotMatch(home, /groupDefault/);
  assert.match(read("app/components/Sidebar.tsx"), /groupDefaultHrefs/);
});
