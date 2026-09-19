import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("new builder persistence tables are additive and never ALTER NTE_* or existing mike_*", function () {
  const opensSql = read("app/lib/builderOpens/schema.sql");
  const opensStore = read("app/lib/builderOpens/store.ts");
  const viewsSql = read("app/lib/savedViews/schema.sql");
  const viewsStore = read("app/lib/savedViews/store.ts");
  const dashSchema = read("app/lib/dashboards/schema.ts");
  const reportSchema = read("app/lib/reports/schema.ts");
  const blob = [opensSql, opensStore, viewsSql, viewsStore, dashSchema, reportSchema].join("\n");
  assert.match(opensSql, /CREATE TABLE IF NOT EXISTS public\.mike_builder_opens/);
  assert.match(viewsSql, /CREATE TABLE IF NOT EXISTS public\.mike_table_views/);
  assert.match(opensSql, /tenant_id uuid NOT NULL/);
  assert.match(opensSql, /user_id text NOT NULL/);
  assert.match(viewsSql, /tenant_id uuid NOT NULL/);
  assert.match(viewsSql, /user_id text NOT NULL/);
  assert.doesNotMatch(blob, /ALTER TABLE/i);
  assert.doesNotMatch(blob, /(?:ALTER|CREATE|DROP)\s+TABLE[\s\S]{0,40}nte_/i);
  assert.doesNotMatch(blob, /commission/i);
  assert.doesNotMatch(opensStore, /ALTER TABLE public\.mike_dashboards/i);
  assert.doesNotMatch(opensStore, /ALTER TABLE public\.mike_reports/i);
});

test("opens store probes before CREATE and list/get stay tenant+user scoped", function () {
  const store = read("app/lib/builderOpens/store.ts");
  assert.match(store, /to_regclass\('public\.mike_builder_opens'\)/);
  assert.match(store, /information_schema\.tables/);
  assert.match(store, /if \(hasOpens\) return/);
  assert.match(store, /tenant_id = \$\{tenantId\}::uuid/);
  assert.match(store, /user_id = \$\{owner\}/);
  assert.match(store, /ON CONFLICT \(tenant_id, user_id, item_kind, item_id\)/);
});

test("saved views store probes before CREATE and never takes client tenant_id", function () {
  const store = read("app/lib/savedViews/store.ts");
  const listApi = read("app/api/table-views/route.ts");
  const itemApi = read("app/api/table-views/[id]/route.ts");
  const importApi = read("app/api/table-views/import/route.ts");
  assert.match(store, /to_regclass\('public\.mike_table_views'\)/);
  assert.match(store, /if \(hasViews\) return/);
  assert.match(store, /AND user_id = \$\{owner\}/);
  assert.match(listApi, /requireApiSessionTenant/);
  assert.match(itemApi, /scoped\.tenant\.tenantId/);
  assert.match(importApi, /importSavedViews/);
  assert.doesNotMatch(listApi + itemApi + importApi, /body\.tenantId/);
});

test("list APIs expose lastOpenedAt and GET item records an open", function () {
  const dashTypes = read("app/lib/dashboards/types.ts");
  const reportTypes = read("app/lib/reports/types.ts");
  const dashList = read("app/lib/dashboards/schema.ts");
  const reportList = read("app/lib/reports/schema.ts");
  const dashGet = read("app/api/dashboards/[id]/route.ts");
  const reportGet = read("app/api/reports/[id]/route.ts");
  const opensApi = read("app/api/builder/opens/route.ts");
  assert.match(dashTypes, /lastOpenedAt: string \| null/);
  assert.match(reportTypes, /lastOpenedAt: string \| null/);
  assert.match(dashList, /openedAtMapSafe\(tenantId, owner, "dashboard"\)/);
  assert.match(reportList, /openedAtMapSafe\(tenantId, owner, "report"\)/);
  assert.match(dashGet, /markOpenedSafe/);
  assert.match(reportGet, /kind: "report"/);
  assert.match(opensApi, /requireApiSessionTab\(MIKES_BUILDER_TAB_ID\)/);
});

test("localStorage keys are preserved for Coder 5 fall-forward", function () {
  const lastOpened = read("app/lib/reports/lastOpened.ts");
  const tableViews = read("app/lib/tableViews.ts");
  const types = read("app/lib/savedViews/types.ts");
  assert.match(read("app/lib/builderOpens/types.ts"), /mcubed\.report-opened\.v1/);
  assert.match(lastOpened, /REPORT_OPENED_STORAGE_KEY/);
  assert.match(lastOpened, /postOpened\("report"/);
  assert.match(tableViews, /TABLE_VIEWS_STORAGE_PREFIX/);
  assert.match(types, /mcubed\.table-views\.v1\./);
});

test("Mike's Builder API prefix covers /api/builder and table-views is session-open", function () {
  const tabs = read("app/lib/nav/tabs.ts");
  assert.match(tabs, /"\/api\/builder"/);
  assert.match(tabs, /"\/api\/dashboard-builder"/);
  assert.match(tabs, /"\/api\/table-views"/);
});

test("contract APIs wrap existing stores and never CREATE dashboard_last_opened", function () {
  const lastOpened = read("app/api/dashboard-builder/last-opened/route.ts");
  const views = read("app/api/dashboard-builder/saved-views/route.ts");
  const viewsItem = read("app/api/dashboard-builder/saved-views/[id]/route.ts");
  const opensSql = read("app/lib/builderOpens/schema.sql");
  const viewsSql = read("app/lib/savedViews/schema.sql");
  const blob = lastOpened + views + viewsItem + opensSql + viewsSql;
  assert.match(lastOpened, /requireDashboardId/);
  assert.match(lastOpened, /kind: "dashboard"/);
  assert.match(lastOpened, /listOpenedAt/);
  assert.match(views, /listSavedViewsForOwner/);
  assert.match(views, /upsertSavedView/);
  assert.match(viewsItem, /updateSavedView/);
  assert.match(viewsItem, /deleteSavedView/);
  assert.doesNotMatch(blob, /CREATE TABLE[\s\S]{0,80}dashboard_last_opened/);
  assert.doesNotMatch(blob, /CREATE TABLE[\s\S]{0,80}dashboard_saved_views/);
  assert.doesNotMatch(lastOpened + views, /body\.tenantId/);
});
