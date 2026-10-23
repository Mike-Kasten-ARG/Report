/**
 * F2: Ask-reachable tenant-data loaders must never use
 * (${companyTag}::text IS NULL OR tenant_id = companyTag).
 * Combined mode binds = ANY(tenantTags). Empty scope denies.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();

export const F2_TENANT_QUERY_FILES = [
  "app/lib/askTools.ts",
  "app/lib/mikes360/salesman360.ts",
  "app/lib/mikes360/productLine360.ts",
  "app/lib/mikes360/lists.ts",
  "app/lib/mikes360/loadCustomerVariance.ts",
  "app/lib/crm/accountPrepLoad.ts",
  "app/lib/crm/meetingPrepLoad.ts",
  "app/lib/crm/askTools.ts",
  "app/api/mikes-360/customers/[id]/variance/route.ts",
  "app/api/crm/accounts/[id]/variance/route.ts",
  "app/api/crm/accounts/[id]/meeting-prep/route.ts",
  "app/lib/returnsLib.ts",
  "app/lib/returnsOverviewCore.ts",
  "app/lib/inventoryLib.ts",
  "app/lib/inventoryOverviewCore.ts",
  "app/lib/inventoryUom.ts",
  "app/lib/opsLib.ts",
  "app/lib/opsOverviewCore.ts",
  "app/lib/opsOverviewSlices.ts",
  "app/lib/opsWarehouseSlices.ts",
  "app/lib/opsWarehouseCore.ts",
  "app/lib/purchasingLib.ts",
  "app/lib/predictive/sales.ts",
  "app/lib/predictive/cash.ts",
  "app/lib/predictive/purchasing.ts",
  "app/lib/predictive/run.ts",
  "app/lib/bi/whyDownLoad.ts",
  "app/lib/invoiceSalesmanResolve.ts",
  "app/api/sales-scorecard/route.ts",
  "app/api/salesperson-scorecard/route.ts",
  "app/api/customer-scorecard/route.ts",
  "app/api/vendor-scorecard/route.ts",
  "app/api/products/route.ts",
  "app/api/vendors/route.ts",
  "app/api/orders/route.ts",
  "app/api/trends/route.ts",
  "app/api/geography/route.ts",
  "app/api/shipvia/route.ts",
];

const TENANT_NULL_ESCAPE =
  /\(\s*\$\{[^}]+\}::text\s+IS NULL OR[\s\S]{0,160}(?:tenant_id|company_tag|companyTag)/gi;

const ANY_TENANT = /=\s*ANY\(\$\{tenantTags\}::text\[\]\)|=\s*ANY\(\$\{scope\.tenantTags\}::text\[\]\)|=\s*ANY\(\$[0-9]+::text\[\]\)|=\s*ANY\(ARRAY\[/;

test("F2 Ask-reachable files have no NULL-escape tenant filter", function () {
  const hits: string[] = [];
  for (let i = 0; i < F2_TENANT_QUERY_FILES.length; i++) {
    const rel = F2_TENANT_QUERY_FILES[i];
    const src = readFileSync(join(ROOT, rel), "utf8");
    const found = src.match(TENANT_NULL_ESCAPE);
    if (found && found.length) hits.push(rel + " (" + found.length + ")");
  }
  assert.deepEqual(hits, [], "Unscoped tenant SQL remains in: " + hits.join(", "));
});

test("F2 loaders bind ANY(tenantTags) or throw on empty scope", function () {
  const missing: string[] = [];
  for (let i = 0; i < F2_TENANT_QUERY_FILES.length; i++) {
    const rel = F2_TENANT_QUERY_FILES[i];
    if (rel === "app/lib/askTools.ts" || rel === "app/lib/predictive/run.ts") continue;
    const src = readFileSync(join(ROOT, rel), "utf8");
    if (
      !ANY_TENANT.test(src) &&
      src.indexOf("resolveScopedTenantTags") < 0 &&
      src.indexOf("tenantScope") < 0
    ) {
      missing.push(rel);
    }
  }
  assert.deepEqual(missing, [], "No ANY(tenantTags) / resolveScopedTenantTags in: " + missing.join(", "));
});

test("CRM account/meeting prep pass tenantScope into loadCustomerVariance", function () {
  const prep = readFileSync(join(ROOT, "app/lib/crm/accountPrepLoad.ts"), "utf8");
  const meeting = readFileSync(join(ROOT, "app/lib/crm/meetingPrepLoad.ts"), "utf8");
  const ask = readFileSync(join(ROOT, "app/lib/crm/askTools.ts"), "utf8");
  assert.match(prep, /loadCustomerVariance\(\{[\s\S]*tenantScope:/);
  assert.match(meeting, /loadCrmAccountPrep\(\{[\s\S]*tenantScope:/);
  assert.match(ask, /name: "get_crm_meeting_prep"[\s\S]*?tenantScope: ctx\.tenantScope/);
  assert.match(ask, /name: "get_crm_account_prep"[\s\S]*?tenantScope: ctx\.tenantScope/);
});

test("Demo product-line candidate lookup is never called with a null tag", function () {
  const tools = readFileSync(join(ROOT, "app/lib/askTools.ts"), "utf8");
  assert.match(tools, /if \(tag && !askProductCandidates\(tag\)\)/);
  assert.match(tools, /await loadProductLineCandidates\(tag\)/);
  assert.doesNotMatch(
    tools,
    /loadProductLineCandidates\(\s*(?:tag|ctx\.companyTag|null)\s*\)[\s\S]{0,40}companyTag == null \? null/
  );
});

test("F2 empty scope cannot fall through unscoped", function () {
  const helper = readFileSync(join(ROOT, "app/lib/tenantScopeQuery.ts"), "utf8");
  assert.match(helper, /export function resolveScopedTenantTags/);
  assert.match(helper, /TENANT_SCOPE_MISMATCH/);
  assert.match(helper, /EMPTY_TENANT_SCOPE/);
  assert.doesNotMatch(helper, /IS NULL OR/);
});
