import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_TENANTS_LABEL, ALL_TENANTS_SELECTION, TENANT_QUERY_PARAM } from "./tenantScopeConstants";
import { querySuffix } from "./auth/tenantFilter";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("S2 filter lists All my tenants and threads ?tenant=", function () {
  const switcher = read("app/components/TenantSwitcher.tsx");
  const filters = read("app/components/SidebarFilters.tsx");
  const sidebar = read("app/components/Sidebar.tsx");
  const hook = read("app/lib/useTenantScope.ts");
  const invoice = read("app/lib/useInvoiceQuery.ts");
  assert.equal(ALL_TENANTS_LABEL, "All my tenants");
  assert.equal(ALL_TENANTS_SELECTION, "all");
  assert.equal(TENANT_QUERY_PARAM, "tenant");
  assert.match(switcher, /ALL_TENANTS_LABEL/);
  assert.match(switcher, /switchSessionTenant/);
  assert.doesNotMatch(switcher, /SELECT_TENANT_API_PATH/);
  assert.match(filters, /ALL_TENANTS_LABEL/);
  assert.match(filters, /showAllTenants/);
  const onTenantChange = sidebar.slice(sidebar.indexOf("onTenantChange"), sidebar.indexOf("const buildHref"));
  assert.match(onTenantChange, /switchSessionTenant/);
  assert.match(onTenantChange, /applyTenantToSearchParams\(params, switched\.urlTenant\)/);
  assert.doesNotMatch(onTenantChange, /params\.set\("tenant"/);
  assert.match(sidebar, /showAllTenants/);
  assert.match(hook, /useTenantFilterValue/);
  assert.match(invoice, /hrefSuffix: querySuffix\(params, tenantId\)/);
  const suffix = querySuffix(new URLSearchParams("year=2026"), "cpg");
  assert.match(suffix, /tenant=cpg/);
});

test("Master tenant switch rewrites URL tenant keys and builder label follows scope", function () {
  const switcher = read("app/components/TenantSwitcher.tsx");
  const picker = read("app/components/StatementLayoutPicker.tsx");
  const builder = read("app/components/StatementBuilder.tsx");
  const budgets = read("app/gl-dash/budgets/page.tsx");
  const constants = read("app/lib/tenantScopeConstants.ts");
  const helper = read("app/lib/auth/tenantSelection.ts");
  assert.match(constants, /applyTenantToSearchParams/);
  assert.match(constants, /TENANT_REQUEST_PARAM_KEYS/);
  assert.match(switcher, /applyTenantToSearchParams/);
  assert.doesNotMatch(switcher, /params\.set\(TENANT_QUERY_PARAM/);
  assert.match(switcher, /switchSessionTenant/);
  assert.match(switcher, /applyTenantToSearchParams\(params, switched\.urlTenant\)/);
  assert.match(helper, /urlTenant: opts\.isMaster \|\| isAll \? "" : tenantId/);
  assert.match(switcher, /isMaster\s*\n\s*\? currentTenantId/);
  assert.match(switcher, /tenantSwitcherSelectPromptVisible\(selected\)/);
  assert.match(switcher, /<option value="" disabled>/);
  assert.match(switcher, /Select a tenant/);
  assert.doesNotMatch(switcher, /tenantSwitcherSelectPromptVisible\(selected \|\| showAll\)/);
  assert.match(picker, /useSelectedTenantId/);
  assert.match(picker, /dataReady/);
  assert.match(picker, /Saved for \{customerLabel\}/);
  assert.match(picker, /loadedFor === tenantId/);
  assert.match(picker, /\[kind, tenantId\]/);
  assert.match(picker, /querySuffix/);
  assert.doesNotMatch(picker, /tenantLabelFromSession/);
  assert.match(builder, /useSelectedTenantId/);
  assert.match(builder, /tenantLabelFromSession/);
  assert.match(builder, /loadedFor === tenantId/);
  assert.match(builder, /\[kind, tenantId\]/);
  assert.match(builder, /querySuffix/);
  assert.match(budgets, /loadedFor === tenantId/);
});
