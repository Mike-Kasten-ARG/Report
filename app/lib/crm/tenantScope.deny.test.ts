import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  crmTenantMatchers,
  nteTenantMatchers,
  resolveCrmPredictTenants,
  resolveCrmTenantId,
} from "./accountsModel";
import { CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "./accountsRoutes";
import { crmApiAuthErrorMessage, PICK_ONE_COMPANY } from "./accountsAuth";
import { crmAskPredictScope, crmAskRequireTenant } from "./askTools";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";
import { TenantAuthError } from "../auth/sessionTenant";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

const SUP_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const YB_SESSION = {
  tenantId: CRM_YB_TENANT_ID,
  tenantCompanyTag: "YB",
};

test("resolveCrmTenantId no longer falls back to the YB tenant", function () {
  assert.equal(resolveCrmTenantId(), null);
  assert.equal(resolveCrmTenantId({}), null);
  assert.equal(resolveCrmTenantId({ tenantId: "" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "   " }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "not-a-uuid" }), null);
  assert.equal(resolveCrmTenantId({ tenantCompanyTag: "sup" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "cpg", tenantCompanyTag: "cpg" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: CRM_YB_TENANT_ID }), CRM_YB_TENANT_ID);
  assert.equal(resolveCrmTenantId({ tenantCompanyTag: CRM_YB_COMPANY_TAG }), CRM_YB_TENANT_ID);
  assert.equal(resolveCrmTenantId(YB_SESSION), CRM_YB_TENANT_ID);
  assert.equal(resolveCrmTenantId({ tenantId: SUP_ID, tenantCompanyTag: "sup" }), SUP_ID);
  const model = read("app/lib/crm/accountsModel.ts");
  assert.match(model, /if \(tenantId\.toLowerCase\(\) === CRM_YB_COMPANY_TAG\) return CRM_YB_TENANT_ID;\s*return null;/);
});

test("CRM API auth denies an empty or invalid tenant instead of defaulting to YB", function () {
  const auth = read("app/lib/crm/accountsAuth.ts");
  assert.match(auth, /resolveCrmTenantId/);
  assert.match(auth, /TenantAuthError/);
  assert.match(auth, /Select a tenant/);
  assert.match(auth, /status: 403/);
  assert.doesNotMatch(auth, /CRM_YB_TENANT_ID/);
  const activity = read("app/lib/crm/activityAuth.ts");
  assert.match(activity, /if \(!tenantId\)/);
  assert.match(activity, /Select a tenant/);
});

test("opportunity variance uses requireApiSessionTenant and never falls back to YB", function () {
  const src = read("app/api/crm/opportunities/variance/route.ts");
  assert.match(src, /requireApiSessionTenant/);
  assert.match(src, /requireCrmAccountsApi/);
  assert.match(src, /Select a tenant/);
  assert.doesNotMatch(src, /companyTagFromSession/);
  assert.doesNotMatch(src, /CRM_YB_COMPANY_TAG/);
  assert.doesNotMatch(src, /from ["'].*auth["']/);
});

test("CRM Ask tools deny when no tenant resolves", function () {
  const missing = crmAskRequireTenant({
    companyTag: null,
    tenantId: "",
    scope: { role: "master", salesmanKeys: null, customerNums: null },
    crmProductAllowed: true,
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.ok === false && missing.error, "Select a tenant");

  const yb = crmAskRequireTenant({
    companyTag: "yb",
    tenantId: "t1",
    scope: { role: "master", salesmanKeys: null, customerNums: null },
    crmProductAllowed: true,
  });
  assert.equal(yb.ok, true);
  assert.equal(yb.ok && yb.tenantId, CRM_YB_TENANT_ID);
});

test("get_crm_predictions is scoped in combined mode and empty tags deny", function () {
  const empty = resolveCrmPredictTenants({ companyTag: null, tenantTags: [], tenantIds: [] });
  assert.equal(empty.ok, false);
  assert.equal(empty.ok === false && empty.error, PICK_ONE_TENANT);

  const missing = resolveCrmPredictTenants({ companyTag: null });
  assert.equal(missing.ok, false);
  assert.equal(missing.ok === false && missing.error, PICK_ONE_TENANT);

  const combinedMany = resolveCrmPredictTenants({
    companyTag: null,
    tenantTags: ["yb", "sup"],
    tenantIds: [CRM_YB_TENANT_ID, SUP_ID],
  });
  assert.equal(combinedMany.ok, false);
  assert.equal(combinedMany.ok === false && combinedMany.error, PICK_ONE_TENANT);

  const combinedYb = resolveCrmPredictTenants({
    companyTag: null,
    tenantTags: ["yb"],
    tenantIds: [CRM_YB_TENANT_ID],
  });
  assert.equal(combinedYb.ok, true);
  assert.equal(combinedYb.ok && combinedYb.tenantId, CRM_YB_TENANT_ID);
  assert.deepEqual(combinedYb.ok && combinedYb.tenantTags, ["yb"]);

  const combinedSup = resolveCrmPredictTenants({
    companyTag: null,
    tenantTags: ["sup"],
    tenantIds: [SUP_ID],
  });
  assert.equal(combinedSup.ok, true);
  assert.equal(combinedSup.ok && combinedSup.tenantId, SUP_ID);
  assert.notEqual(combinedSup.ok && combinedSup.tenantId, CRM_YB_TENANT_ID);

  const askEmpty = crmAskPredictScope({
    companyTag: null,
    tenantId: CRM_YB_TENANT_ID,
    tenantScope: {
      mode: "combined",
      tenants: [],
      tenantIds: [],
      tenantTags: [],
      salesmanByTenant: {},
      demo: false,
      cacheKey: "empty",
      primary: { id: "", tag: "", name: "" },
    },
    scope: { role: "master", salesmanKeys: null, customerNums: null },
    crmProductAllowed: true,
  });
  assert.equal(askEmpty.ok, false);
  assert.equal(askEmpty.ok === false && askEmpty.error, PICK_ONE_TENANT);

  const tools = read("app/lib/crm/askTools.ts");
  assert.match(tools, /crmAskPredictScope/);
  assert.match(tools, /tenantTags: predictScope\.tenantTags/);
  assert.doesNotMatch(tools, /companyTag:\s*ctx\.companyTag,\s*tenantId:\s*gated\.tenantId/);
});

test("tsx is pinned to 4.19.2 so test module mocks keep working", function () {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.devDependencies.tsx, "4.19.2");
  const pin = read("scripts/run-tests.mjs");
  assert.match(pin, /export const TSX_PIN = "tsx@4.19.2"/);
});

test("crmTenantMatchers is UUID-only and empty denies; nte matchers may include tags", function () {
  assert.deepEqual(crmTenantMatchers(""), []);
  assert.deepEqual(crmTenantMatchers("yb"), []);
  assert.deepEqual(crmTenantMatchers(CRM_YB_TENANT_ID), [CRM_YB_TENANT_ID]);
  assert.deepEqual(nteTenantMatchers(CRM_YB_TENANT_ID), [CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]);
  const model = read("app/lib/crm/accountsModel.ts");
  assert.match(model, /if \(!id \|\| !isCrmTenantUuid\(id\)\) return \[\];/);
  assert.match(model, /export function nteTenantMatchers/);
});

test("account variance and meeting-prep use the session company tag and never YB fallback", function () {
  const variance = read("app/api/crm/accounts/[id]/variance/route.ts");
  const meeting = read("app/api/crm/accounts/[id]/meeting-prep/route.ts");
  assert.match(variance, /gated\.companyTag/);
  assert.match(variance, /Select a tenant/);
  assert.doesNotMatch(variance, /CRM_YB_COMPANY_TAG/);
  assert.doesNotMatch(variance, /requireMasterAdmin/);
  assert.match(meeting, /gated\.companyTag/);
  assert.match(meeting, /Select a tenant/);
  assert.doesNotMatch(meeting, /CRM_YB_COMPANY_TAG/);
  assert.doesNotMatch(meeting, /requireMasterAdmin/);
});

test("requireCrmAccountsApi remaps combined Pick one tenant to Pick one company", function () {
  assert.equal(PICK_ONE_COMPANY, "Pick one company");
  assert.notEqual(PICK_ONE_COMPANY, PICK_ONE_TENANT);
  const combined = new TenantAuthError(400, PICK_ONE_TENANT);
  assert.equal(crmApiAuthErrorMessage(combined), PICK_ONE_COMPANY);
  assert.equal(crmApiAuthErrorMessage(new TenantAuthError(403, "Select a tenant")), "Select a tenant");
  const auth = read("app/lib/crm/accountsAuth.ts");
  assert.match(auth, /getSessionTenant/);
  assert.match(auth, /PICK_ONE_COMPANY/);
  assert.match(auth, /companyTag/);
  assert.doesNotMatch(auth, /CRM_YB_TENANT_ID/);
});

test("assignment and contact override writers persist session tenant UUID, not company tag", function () {
  const store = read("app/lib/crm/assignmentStore.ts");
  const overrides = read("app/lib/crm/contactOverrides.ts");
  assert.match(store, /const tenant = textKey\(opts\.tenantId\)/);
  assert.match(store, /INSERT INTO public\.crm_territories/);
  assert.match(store, /INSERT INTO public\.crm_account_assignments/);
  assert.match(store, /INSERT INTO public\.crm_account_assignment_history/);
  assert.doesNotMatch(store, /out\.push\(tag\)/);
  assert.match(store, /return crmTenantMatchers\(tenantId\)/);
  assert.match(overrides, /const tenant = text\(opts\.tenantId\)/);
  assert.match(overrides, /INSERT INTO public\.crm_contact_overrides/);
  assert.doesNotMatch(overrides, /companyTag/);
});

test("listWarehouseQuotes denies empty tenantId before getCrmSql", function () {
  const src = read("app/lib/crm/quoteTruth.ts");
  assert.match(src, /const matchers = requireNteTenantMatchers\(opts\.tenantId, opts\.companyTag\);/);
  assert.match(src, /export async function listWarehouseQuotes[\s\S]*requireNteTenantMatchers[\s\S]*wrapCrmDb/);
});
