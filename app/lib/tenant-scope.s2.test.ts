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
  assert.match(switcher, /SELECT_TENANT_API_PATH/);
  assert.match(filters, /ALL_TENANTS_LABEL/);
  assert.match(filters, /showAllTenants/);
  assert.match(sidebar, /params\.set\("tenant"/);
  assert.match(sidebar, /showAllTenants/);
  assert.doesNotMatch(sidebar, /updateSession\(\{ tenantId/);
  assert.match(hook, /useTenantFilterValue/);
  assert.match(invoice, /hrefSuffix: querySuffix\(params, tenantId\)/);
  const suffix = querySuffix(new URLSearchParams("year=2026"), "cpg");
  assert.match(suffix, /tenant=cpg/);
});

test("Master tenant switch rewrites URL tenant keys and builder label follows scope", function () {
  const switcher = read("app/components/TenantSwitcher.tsx");
  const picker = read("app/components/StatementLayoutPicker.tsx");
  const builder = read("app/components/StatementBuilder.tsx");
  const constants = read("app/lib/tenantScopeConstants.ts");
  assert.match(constants, /applyTenantToSearchParams/);
  assert.match(constants, /TENANT_REQUEST_PARAM_KEYS/);
  assert.match(switcher, /applyTenantToSearchParams/);
  assert.doesNotMatch(switcher, /params\.set\(TENANT_QUERY_PARAM/);
  assert.match(switcher, /SELECT_TENANT_API_PATH/);
  assert.match(switcher, /applyTenantToSearchParams\(params, isMaster \? "" : next\)/);
  assert.match(switcher, /isMaster\s*\n\s*\? currentTenantId/);
  assert.match(picker, /useSelectedTenantId/);
  assert.match(picker, /tenantLabelFromSession/);
  assert.match(picker, /Saved for \{customerLabel\}/);
  assert.match(picker, /\[kind, tenantId\]/);
  assert.match(picker, /querySuffix/);
  assert.match(builder, /useSelectedTenantId/);
  assert.match(builder, /tenantLabelFromSession/);
  assert.match(builder, /\[kind, tenantId\]/);
  assert.match(builder, /querySuffix/);
});
