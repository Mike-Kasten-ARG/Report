import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function probeBeforeCreate(src: string, table: string) {
  const probe = src.indexOf("SELECT 1 FROM public." + table + " LIMIT 0");
  const create = src.indexOf("CREATE TABLE IF NOT EXISTS public." + table);
  assert.ok(probe >= 0, "missing probe for " + table);
  assert.ok(create >= 0, "missing CREATE for " + table);
  assert.ok(probe < create, table + " must be probed before CREATE");
}

test("membership_field_permissions is never CREATE-ed at runtime", function () {
  const store = read("app/lib/auth/fieldPermissions.ts");
  const sql = read("app/lib/auth/fieldPermissions.sql");
  const rollback = read("app/lib/auth/fieldPermissions.rollback.sql");
  assert.doesNotMatch(store, /CREATE TABLE IF NOT EXISTS/i);
  assert.doesNotMatch(store, /ALTER TABLE/i);
  assert.match(store, /42P01|isUndefinedTable/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.membership_field_permissions/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.membership_field_permissions TO authenticator/);
  assert.match(rollback, /DROP TABLE IF EXISTS public\.membership_field_permissions/);
  assert.match(rollback, /REVOKE SELECT, INSERT, UPDATE, DELETE ON public\.membership_field_permissions FROM authenticator/);
  assert.doesNotMatch(read("app/lib/service/owner-setup.sql"), /membership_field_permissions/);
  assert.doesNotMatch(read("app/lib/tenants/schema.sql"), /membership_field_permissions/);
});

test("crm_user_salesman is probed on BI and never CREATE-ed", function () {
  const store = read("app/lib/auth/crmRolesStore.ts");
  const admin = read("app/lib/auth/crmSalesmanAdmin.ts");
  const adminStore = read("app/lib/auth/crmSalesmanAdminStore.ts");
  assert.match(store, /SELECT 1 FROM public\.crm_user_salesman LIMIT 0/);
  assert.doesNotMatch(store, /CREATE TABLE/i);
  assert.doesNotMatch(store, /crm_user_slsman/);
  assert.doesNotMatch(store, /crm_manager_reps/);
  assert.doesNotMatch(admin, /CREATE TABLE/i);
  assert.doesNotMatch(admin, /ALTER TABLE/i);
  assert.doesNotMatch(adminStore, /CREATE TABLE/i);
  assert.doesNotMatch(adminStore, /ALTER TABLE/i);
  assert.match(admin, /GRANT INSERT, UPDATE, DELETE ON public\.crm_user_salesman/);
});

test("BI core stores probe tables before CREATE on public", function () {
  probeBeforeCreate(read("app/lib/briefing/settings.ts"), "morning_brief_settings");
  probeBeforeCreate(read("app/lib/briefing/settings.ts"), "morning_brief_send_log");
  probeBeforeCreate(read("app/lib/mom/schema.ts"), "mom_snapshots");
  probeBeforeCreate(read("app/lib/glBudget/schema.ts"), "gl_budget");
  probeBeforeCreate(read("app/lib/glBudget/schema.ts"), "gl_budget_line");
  probeBeforeCreate(read("app/lib/glBudget/schema.ts"), "gl_budget_import_map");
  const glBudgetSchema = read("app/lib/glBudget/schema.ts");
  assert.match(glBudgetSchema, /SELECT version_kind, scope_kind/);
  assert.doesNotMatch(glBudgetSchema, /ALTER TABLE/);
  assert.doesNotMatch(glBudgetSchema, /ADD COLUMN IF NOT EXISTS/);
  probeBeforeCreate(read("app/lib/glStatement/store.ts"), "gl_statement_layout");
  probeBeforeCreate(read("app/lib/audit/write.ts"), "audit_events");
  probeBeforeCreate(read("app/lib/theme/store.ts"), "user_theme_preferences");
  probeBeforeCreate(read("app/lib/auth/tabPermissions.ts"), "membership_tab_permissions");
  probeBeforeCreate(read("app/lib/auth/productAccessStore.ts"), "tenant_product_access");
  probeBeforeCreate(read("app/lib/auth/crmUserAccessStore.ts"), "crm_user_access");
  probeBeforeCreate(read("app/lib/askSaved/store.ts"), "ask_mike_saved_prompts");
  probeBeforeCreate(read("app/lib/askSchedules/store.ts"), "ask_mike_schedules");
  probeBeforeCreate(read("app/lib/crm/contactOverrides.ts"), "crm_contact_overrides");
  probeBeforeCreate(read("app/lib/crm/assignmentStore.ts"), "crm_territories");
  probeBeforeCreate(read("app/lib/crm/assignmentStore.ts"), "crm_account_assignments");
  probeBeforeCreate(read("app/lib/crm/assignmentStore.ts"), "crm_account_assignment_history");
  probeBeforeCreate(read("app/lib/importHealthStore.ts"), "import_health_snapshots");
});

test("setup errors stay TODO(backend) and list APIs stay usable", function () {
  const briefingRoute = read("app/api/briefing/settings/route.ts");
  const momRoute = read("app/api/mom/snapshots/route.ts");
  const glRoute = read("app/api/gl/budgets/route.ts");
  const auditRoute = read("app/api/settings/audit/route.ts");
  const themeRoute = read("app/api/settings/theme/route.ts");
  assert.match(briefingRoute, /dbError: publicDbSetupMessage/);
  assert.match(momRoute, /dbError: publicDbSetupMessage/);
  assert.match(glRoute, /dbError: publicDbSetupMessage/);
  assert.match(auditRoute, /dbError: publicDbSetupMessage/);
  assert.match(themeRoute, /dbError: publicDbSetupMessage/);
  assert.match(read("app/lib/briefing/settings.ts"), /TODO\(backend\): create public\.morning_brief_settings/);
  assert.match(read("app/lib/mom/schema.ts"), /TODO\(backend\): create public\.mom_snapshots/);
  assert.match(read("app/lib/glBudget/schema.ts"), /TODO\(backend\): create public\.gl_budget/);
  assert.match(read("app/lib/glBudget/schema.ts"), /TODO\(backend\): create public\.gl_budget_import_map/);
  assert.match(read("app/lib/glStatement/store.ts"), /TODO\(backend\): create public\.gl_statement_layout/);
  assert.match(read("app/lib/audit/write.ts"), /TODO\(backend\): create public\.audit_events/);
  assert.match(read("app/lib/theme/store.ts"), /TODO\(backend\): create public\.user_theme_preferences/);
  assert.match(read("app/lib/auth/tabPermissions.ts"), /TODO\(backend\): create public\.membership_tab_permissions/);
  assert.match(read("app/lib/auth/productAccessStore.ts"), /TODO\(backend\): create public\.tenant_product_access/);
  assert.match(read("app/lib/auth/crmUserAccess.ts"), /TODO\(backend\): create public\.crm_user_access/);
  assert.match(read("app/lib/importHealthStore.ts"), /TODO\(backend\): create public\.import_health_snapshots/);
});

test("Custom Brief columns are probed and never ALTER-ed on the request path", function () {
  const probe = read("app/lib/briefing/customBriefProbe.ts");
  const settings = read("app/lib/briefing/settings.ts");
  const pack = read("app/lib/briefing/custom-brief.sql");
  assert.match(probe, /SELECT custom_brief_enabled, custom_brief_prompt_ids, custom_brief_user_id/);
  assert.equal(settings.indexOf("ADD COLUMN IF NOT EXISTS custom_brief_"), -1);
  assert.equal(probe.indexOf("ALTER TABLE"), -1);
  assert.match(pack, /ADD COLUMN IF NOT EXISTS custom_brief_enabled/);
  assert.match(pack, /ADD COLUMN IF NOT EXISTS custom_brief_prompt_ids/);
  assert.match(pack, /ADD COLUMN IF NOT EXISTS custom_brief_user_id/);
});
