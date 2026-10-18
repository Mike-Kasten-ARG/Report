#!/usr/bin/env node
import { existsSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const checks = [];

function check(name, ok, detail) {
  checks.push({ name: name, ok: !!ok, detail: detail || "" });
}

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function exists(rel) {
  return existsSync(join(root, rel));
}

const opensSql = read("app/lib/builderOpens/schema.sql");
const opensStore = read("app/lib/builderOpens/store.ts");
const viewsSql = read("app/lib/savedViews/schema.sql");
const viewsStore = read("app/lib/savedViews/store.ts");
const opensApi = read("app/api/builder/opens/route.ts");
const opensImport = read("app/api/builder/opens/import/route.ts");
const viewsApi = read("app/api/table-views/route.ts");
const viewsItem = read("app/api/table-views/[id]/route.ts");
const viewsImport = read("app/api/table-views/import/route.ts");
const contractOpened = read("app/api/dashboard-builder/last-opened/route.ts");
const contractViews = read("app/api/dashboard-builder/saved-views/route.ts");
const contractViewsItem = read("app/api/dashboard-builder/saved-views/[id]/route.ts");
const contract = read("app/lib/dashboardBuilder/contract.ts");
const dashGet = read("app/api/dashboards/[id]/route.ts");
const reportGet = read("app/api/reports/[id]/route.ts");
const lastOpened = read("app/lib/reports/lastOpened.ts");
const tableViews = read("app/lib/tableViews.ts");
const tabs = read("app/lib/nav/tabs.ts");
const pkg = read("package.json");
const listUi = read("app/components/dashboards/DashboardList.tsx");
const reportList = read("app/components/reports/ReportList.tsx");
const dataTable = read("app/components/DataTable.tsx");

check("opens table", /CREATE TABLE IF NOT EXISTS public\.mike_builder_opens/.test(opensSql));
check("views table", /CREATE TABLE IF NOT EXISTS public\.mike_table_views/.test(viewsSql));
check("tenant + user on opens", /tenant_id uuid NOT NULL/.test(opensSql) && /user_id text NOT NULL/.test(opensSql));
check("tenant + user on views", /tenant_id uuid NOT NULL/.test(viewsSql) && /user_id text NOT NULL/.test(viewsSql));
check("no ALTER existing mike_*", !/ALTER TABLE public\.mike_/.test(opensSql + viewsSql + opensStore + viewsStore));
check("no NTE DDL", !/nte_/i.test(opensSql + viewsSql + opensStore + viewsStore));
check("no commissions", !/commission/i.test(opensSql + viewsSql + opensStore + viewsStore + opensApi + viewsApi));
check("opens probe before create", /to_regclass/.test(opensStore) && /if \(hasOpens\) return/.test(opensStore));
check("views probe before create", /to_regclass/.test(viewsStore) && /if \(hasViews\) return/.test(viewsStore));
check("opens API builder gate", /requireApiSessionTab\(MIKES_BUILDER_TAB_ID\)/.test(opensApi));
check("opens import", /importOpened/.test(opensImport));
check("views API session tenant", /requireApiSessionTenant/.test(viewsApi) && /requireApiSessionTenant/.test(viewsItem));
check("views import", /importSavedViews/.test(viewsImport));
check("GET dashboard marks open", /markOpenedSafe/.test(dashGet) && /kind: "dashboard"/.test(dashGet));
check("GET report marks open", /markOpenedSafe/.test(reportGet) && /kind: "report"/.test(reportGet));
check("localStorage report key kept", /REPORT_OPENED_STORAGE_KEY/.test(lastOpened) && /mcubed\.report-opened\.v1/.test(read("app/lib/builderOpens/types.ts")));
check("localStorage table-views key kept", /TABLE_VIEWS_STORAGE_PREFIX/.test(tableViews) && /mcubed\.table-views\.v1/.test(read("app/lib/savedViews/types.ts")));
check("api prefixes", /"\/api\/builder"/.test(tabs) && /"\/api\/dashboard-builder"/.test(tabs) && /"\/api\/table-views"/.test(tabs));
check("contract last-opened aliases mike_builder_opens", /requireDashboardId/.test(contractOpened) && /listOpenedAt/.test(contractOpened) && /kind: "dashboard"/.test(contractOpened));
check("contract saved-views alias mike_table_views", /listSavedViewsForOwner/.test(contractViews) && /updateSavedView/.test(contractViewsItem) && /deleteSavedView/.test(contractViewsItem));
check("no second last-opened table", !/CREATE TABLE[\s\S]{0,80}dashboard_last_opened/.test(opensSql + contract) && /mike_builder_opens/.test(opensSql));
check("no second saved-views table", !/CREATE TABLE[\s\S]{0,80}dashboard_saved_views/.test(viewsSql + contract) && /mike_table_views/.test(viewsSql));
check("legacy keys are read-once not invented writes", /askmike\.dashboard\.lastOpened/.test(contract) && /dashboardBuilder\.savedViews/.test(contract) && !/localStorage\.setItem\("askmike\.dashboard/.test(read("app/lib/builderOpens/client.ts") + read("app/lib/savedViews/client.ts")));
check("Coder 5 list sort is read-only lastOpenedAt", /fetchCoder2LastOpened/.test(listUi) && /lastOpenedAt/.test(listUi) && !/method: "POST"/.test(read("app/lib/dashboards/lastOpenedRead.ts")));
check("Coder 5 still owns ReportList localStorage sort", /compareLastOpened/.test(reportList));
check("Coder 5 still owns DataTable localStorage glue", /readSavedViews\(tableId\)/.test(dataTable));
check("npm test includes persistence tests", /scripts\/run-tests\.mjs/.test(pkg) && exists("app/lib/builderPersistence.test.ts") && exists("app/lib/builderOpens/normalize.test.ts"));

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Builder persistence check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
