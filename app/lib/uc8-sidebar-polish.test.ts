import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ALL_TENANTS_LABEL } from "./tenantScopeConstants";
import { tenantLabelFromSession } from "./auth/tenantFilter";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("combined sidebar and welcome label All my tenants, not the primary tenant name", function () {
  assert.equal(
    tenantLabelFromSession({
      tenantId: "bf-id",
      tenantName: "BF",
      tenantCompanyTag: "bf",
      tenantSelection: "all",
    }),
    ALL_TENANTS_LABEL
  );
  const filters = read("app/components/SidebarFilters.tsx");
  assert.match(filters, /combinedSelected/);
  assert.match(filters, /ALL_TENANTS_LABEL/);
  const sidebar = read("app/components/Sidebar.tsx");
  assert.match(sidebar, /allowedTenantIds/);
  assert.match(sidebar, /tenantSelection === "all"/);
  assert.match(sidebar, /selectedTenantId=\{selectedFilterTenantId\}/);
  const auth = read("app/components/SidebarAuth.tsx");
  assert.match(auth, /sidebarFooterTenantLabel/);
  assert.match(auth, /selectedTenantId/);
  const home = read("app/page.tsx");
  assert.match(home, /tenantLabelFromSession/);
});

test("single-tenant users do not see the tenant dropdown", function () {
  const filters = read("app/components/SidebarFilters.tsx");
  assert.match(filters, /showAllTenants \|\| tenantOptions\.length > 1/);
  const switcher = read("app/components/TenantSwitcher.tsx");
  assert.match(switcher, /tenants\.length > 1/);
});

test("client dash loaders reset when the tenant suffix changes", function () {
  const brief = read("app/lib/useBriefLoad.ts");
  const ops = read("app/lib/useOpsOverviewLoad.ts");
  const core = read("app/lib/useCoreThenSlices.ts");
  const cache = read("app/lib/format/dashCache.ts");
  assert.match(brief, /seenSuffix !== suffix/);
  assert.match(brief, /skipCacheRef/);
  assert.match(ops, /seenSuffix !== suffix/);
  assert.match(ops, /skipCacheRef/);
  assert.match(core, /seenKey !== loadKey/);
  assert.match(core, /skipCacheRef/);
  assert.match(cache, /user\.tenantSelection/);
});
