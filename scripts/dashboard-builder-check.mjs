#!/usr/bin/env node
import { readFileSync } from "fs";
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

const tabs = read("app/lib/nav/tabs.ts");
const actions = read("app/lib/audit/actions.ts");
const schemaSql = read("app/lib/dashboards/schema.sql");
const schemaTs = read("app/lib/dashboards/schema.ts");
const types = read("app/lib/dashboards/types.ts");
const normalize = read("app/lib/dashboards/normalize.ts");
const templates = read("app/lib/dashboards/templates.ts");
const listApi = read("app/api/dashboards/route.ts");
const itemApi = read("app/api/dashboards/[id]/route.ts");
const previewApi = read("app/api/dashboards/preview/route.ts");
const listUi = read("app/components/dashboards/DashboardList.tsx");
const studioUi = read("app/components/dashboards/DashboardStudio.tsx");
const listPage = read("app/mikes-builder/dashboards/page.tsx");
const editPage = read("app/mikes-builder/dashboards/[id]/page.tsx");
const askOpen = read("app/lib/askMikeOpen.ts");
const reportCheck = read("scripts/report-builder-check.mjs");

check("nav parent Mike's Builder", /name: "Mike's Builder"/.test(tabs) && /MIKES_BUILDER_TAB_ID/.test(tabs) && !/name: "Mike's Report Builder"/.test(tabs));
check("nav child Report Builder", /MIKES_BUILDER_REPORT_SUBTAB/.test(tabs) && /path: "\/mikes-report-builder"/.test(tabs));
check(
  "nav child Dashboard Builder",
  /MIKES_BUILDER_DASHBOARD_SUBTAB/.test(tabs) && /path: "\/mikes-builder\/dashboards"/.test(tabs)
);
check("nav siblings list", /MIKES_BUILDER_SUBTABS/.test(tabs) && /MIKES_BUILDER_REPORT_SUBTAB/.test(tabs) && /MIKES_BUILDER_DASHBOARD_SUBTAB/.test(tabs));
check("nav path prefixes from subtabs", /mikesBuilderPathPrefixes/.test(tabs) && /subtabs: MIKES_BUILDER_SUBTABS/.test(tabs));
check("nav api prefix", /"\/api\/dashboards"/.test(tabs) && /"\/api\/reports"/.test(tabs));
check("permission key unchanged", /MIKES_BUILDER_TAB_ID = MIKES_REPORT_BUILDER_TAB_ID/.test(tabs) && /MIKES_REPORT_BUILDER_TAB_ID = "mikes-report-builder"/.test(tabs));
check("grantable default-on", /GRANTABLE_NAV = NAV_SECTIONS.filter/.test(tabs));
check("schema table", /CREATE TABLE IF NOT EXISTS public\.mike_dashboards/.test(schemaSql));
check("probe before ddl", /to_regclass/.test(schemaTs) && /information_schema\.tables/.test(schemaTs));
check("skip create when present", /if \(hasDashboards\) return/.test(schemaTs));
check("create only when missing", /if \(hasDashboards\) return/.test(schemaTs) && /CREATE TABLE IF NOT EXISTS public\.mike_dashboards/.test(schemaTs));
check("schema tenant + owner", /tenant_id uuid NOT NULL/.test(schemaSql) && /created_by text NOT NULL/.test(schemaSql));
check("schema scope check", /scope text NOT NULL DEFAULT 'user'/.test(schemaSql) && /CHECK \(scope IN \('user', 'tenant'\)\)/.test(schemaSql));
check("schema pin", /pinned boolean NOT NULL DEFAULT false/.test(schemaSql));
check("store list tenant scoped", /tenant_id = \$\{tenantId\}::uuid/.test(schemaTs));
check(
  "store visibility user or tenant",
  /created_by = \$\{owner\} OR scope = 'tenant'/.test(schemaTs)
);
check("store writes never take client tenant", !/body\.tenantId/.test(listApi) && !/body\.tenantId/.test(itemApi));
check("types scope", /"user"/.test(types) && /"tenant"/.test(types));
check("widget types", /"kpi"/.test(types) && /"chart"/.test(types) && /"table"/.test(types) && /"text"/.test(types) && /"ask"/.test(types));
check("normalize scope", /normalizeScope/.test(normalize) && /tenant/.test(normalize));
check("ask prompt helper", /buildDashboardAskPrompt/.test(normalize));
check("templates executive", /id: "executive-snapshot"/.test(templates));
check("api list gate", /requireApiSessionTab\(MIKES_BUILDER_TAB_ID\)/.test(listApi));
check("api stamps session user", /userId: scoped\.tenant\.userId/.test(listApi) && /tenantId: scoped\.tenant\.tenantId/.test(listApi));
check("api item crud", /export async function GET/.test(itemApi) && /export async function PUT/.test(itemApi) && /export async function DELETE/.test(itemApi));
check("preview reuses ask tools", /resolveDashboardLayout/.test(previewApi));
check("audit actions", /DASHBOARD_CREATE/.test(actions) && /dashboard\.create/.test(actions) && /dashboard\.delete/.test(actions));
check("list route", /DashboardList/.test(listPage));
check("edit route", /DashboardStudio/.test(editPage));
check("ui empty + scope", /No private dashboards yet/.test(listUi) && /Private to me/.test(listUi) && /Shared with tenant/.test(listUi));
check("studio ask mike", /Summarize with Ask Mike/.test(studioUi) && /\/api\/ask\/saved/.test(studioUi));
check("openAskMike predict opt", /predict/.test(askOpen));
check("report builder check still present", /MIKES_REPORT_BUILDER_TAB_ID/.test(reportCheck));
check("demo name overlay on dashboard resolve", /demoPayload/.test(read("app/lib/dashboards/resolve.ts")));
check("archive instead of immediate delete", /archived: true/.test(itemApi) && /permanent/.test(itemApi) && /Archive/.test(listUi) && /Restore/.test(listUi));
check("unique dashboard names", /uniqueDashboardName/.test(schemaTs) && /uniqueDashboardName/.test(read("app/lib/dashboards/names.ts")));
check("layout hygiene fields no SQL alter", /archived\?: boolean/.test(types) && /templateId\?: string/.test(types) && !/ALTER TABLE/.test(schemaTs) && !/ALTER TABLE/.test(schemaSql) && !/NTE_/.test(schemaTs));
check("draft helper", /isDraftLayout/.test(normalize) && /Draft/.test(listUi));
check("reuse empty untitled", /findReusableEmptyDashboard/.test(listApi) && /Resume blank draft|Untitled dashboard/.test(listUi));
check("empty leave confirm", /This dashboard is still empty/.test(studioUi) && /beforeunload/.test(studioUi));
check(
  "last opened read-only sort hook",
  /sorted by last opened/.test(listUi) &&
    /fetchCoder2LastOpened/.test(listUi) &&
    /CODER2_LAST_OPENED_GET/.test(read("app/lib/dashboards/lastOpenedRead.ts")) &&
    !/localStorage\.(get|set)Item/.test(read("app/lib/dashboards/lastOpenedRead.ts")) &&
    !/markDashboardOpened/.test(studioUi) &&
    !/askmike\.dashboard/.test(listUi) &&
    !/dashboardBuilder\.savedViews/.test(listUi)
);
check("thumbnails", /DashboardThumb/.test(listUi));
check("no coder2 persistence tables here", !/dashboard_last_opened/.test(schemaTs) && !/dashboard_saved_views/.test(schemaTs) && !/dashboard_last_opened/.test(schemaSql));
check("no dashboard-builder write routes", !/method: "POST"/.test(read("app/lib/dashboards/lastOpenedRead.ts")));
check("reads coder2 opens get without posting", /CODER2_BUILDER_OPENS_GET/.test(read("app/lib/dashboards/lastOpenedRead.ts")) && !/\/api\/builder\/opens/.test(studioUi));
check("lastOpenedAt on list items", /lastOpenedAt: string \| null/.test(types));
check("opens attached without ALTER mike_dashboards", /openedAtMapSafe/.test(schemaTs) && !/ALTER TABLE/.test(schemaTs) && !/ALTER TABLE/.test(schemaSql));
check("GET marks last opened", /markOpenedSafe/.test(itemApi));
check("builder opens prefix", /"\/api\/builder"/.test(tabs) && /"\/api\/dashboard-builder"/.test(tabs));
check(
  "home screen additive table",
  /CREATE TABLE IF NOT EXISTS public\.user_home_dashboards/.test(read("app/lib/homeDashboard/schema.sql")) &&
    /PRIMARY KEY \(tenant_id, user_id\)/.test(read("app/lib/homeDashboard/schema.sql")) &&
    /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.user_home_dashboards TO <DATABASE_URL_ROLE>/.test(
      read("app/lib/homeDashboard/schema.sql")
    ) &&
    /SELECT 1 FROM public\.user_home_dashboards LIMIT 0/.test(read("app/lib/homeDashboard/store.ts")) &&
    !/CREATE TABLE IF NOT EXISTS/i.test(read("app/lib/homeDashboard/store.ts")) &&
    !/sql`[\s\S]{0,120}CREATE TABLE/i.test(read("app/lib/homeDashboard/store.ts")) &&
    !/ALTER TABLE/.test(read("app/lib/homeDashboard/schema.sql")) &&
    !/ALTER TABLE/.test(read("app/lib/homeDashboard/store.ts")) &&
    !/ALTER[\s\S]{0,40}nte_/i.test(read("app/lib/homeDashboard/schema.sql")) &&
    !/ALTER[\s\S]{0,40}nte_/i.test(read("app/lib/homeDashboard/store.ts"))
);
check(
  "home screen studio + post-login only",
  /Set as Home Screen/.test(studioUi) &&
    /Clear home screen/.test(studioUi) &&
    /resolvePostLoginPath/.test(read("app/login/continue/page.tsx")) &&
    /href="\/"/.test(read("app/components/Sidebar.tsx")) &&
    />Home</.test(read("app/components/Sidebar.tsx")) &&
    !/resolvePostLogin/.test(read("app/page.tsx"))
);

let failed = 0;
for (let i = 0; i < checks.length; i++) {
  const row = checks[i];
  console.log((row.ok ? "PASS" : "FAIL") + "  " + row.name + (row.detail ? "  " + row.detail : ""));
  if (!row.ok) failed += 1;
}
console.log("Dashboard builder check: " + (checks.length - failed) + "/" + checks.length);
process.exit(failed ? 1 : 0);
