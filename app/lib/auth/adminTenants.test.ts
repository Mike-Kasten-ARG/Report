import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ADMIN_TENANTS_API_PATH,
  ADMIN_TENANTS_LIST_PATH,
  adminTenantApiPath,
  adminTenantHref,
  parseAdminTenantPatch,
  productAccessSummary,
  serializeAdminTenant,
} from "./adminTenants";
import { askMikeAdminApiHref, askMikeAdminHref, readyAskMikeAdminNav } from "./askMikeAdmin";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("tenant screens use Coder 1 Admin hrefs under /admin/tenants", function () {
  assert.equal(ADMIN_TENANTS_LIST_PATH, askMikeAdminHref("tenants"));
  assert.equal(ADMIN_TENANTS_API_PATH, askMikeAdminApiHref("tenants"));
  assert.equal(ADMIN_TENANTS_LIST_PATH, "/admin/tenants");
  assert.equal(ADMIN_TENANTS_API_PATH, "/api/admin/tenants");
  assert.equal(adminTenantHref("t-1"), "/admin/tenants/t-1");
  assert.equal(adminTenantApiPath(), "/api/admin/tenants");
  assert.equal(adminTenantApiPath("t-1"), "/api/admin/tenants/t-1");
  const ready = readyAskMikeAdminNav();
  let tenants = 0;
  for (let i = 0; i < ready.length; i++) {
    if (ready[i].id === "tenants") {
      tenants += 1;
      assert.equal(ready[i].path, "/admin/tenants");
      assert.equal(ready[i].ready, true);
    }
  }
  assert.equal(tenants, 1);
});

test("serialize + patch planning matches public.tenants fields", function () {
  const row = serializeAdminTenant(
    {
      id: "t-1",
      name: "MG Co",
      slug: "mg",
      company_tag: "mg",
      active: true,
      displayLabel: "MG Co",
    },
    { bi: true, crm: true, collections: false }
  );
  assert.deepEqual(row, {
    id: "t-1",
    name: "MG Co",
    slug: "mg",
    companyTag: "mg",
    active: true,
    displayLabel: "MG Co",
    products: { bi: true, crm: true, collections: false },
  });
  assert.equal(productAccessSummary(row.products), "BI · CRM");
  assert.deepEqual(parseAdminTenantPatch({ name: "  New Co  " }), { name: "New Co" });
  assert.deepEqual(parseAdminTenantPatch({ active: false }), { active: false });
  assert.deepEqual(parseAdminTenantPatch({ products: { bi: true, crm: false, collections: true } }), {
    products: { bi: true, crm: false, collections: true },
  });
  assert.deepEqual(parseAdminTenantPatch({ slug: "SUP" }), { slug: "SUP" });
  assert.deepEqual(parseAdminTenantPatch({ companyTag: "YB" }), { companyTag: "yb" });
  assert.throws(function () {
    parseAdminTenantPatch({});
  }, /name, slug, companyTag, active, or products/);
});

test("Admin tenant CRUD uses Coder 1 gate and does not own the shell", function () {
  assert.equal(existsSync(join(root, "app/lib/auth/askMikeAdmin.ts")), true);
  assert.equal(existsSync(join(root, "app/lib/auth/askMikeAdminGate.ts")), true);
  assert.equal(existsSync(join(root, "app/admin/layout.tsx")), true);
  assert.equal(existsSync(join(root, "app/lib/auth/adminGate.ts")), false);

  const list = read("app/admin/tenants/page.tsx");
  assert.match(list, /ADMIN_TENANTS_API_PATH/);
  assert.match(list, /adminTenantHref/);
  assert.match(list, /Add tenant/);
  assert.doesNotMatch(list, /AskMikeAdminChrome|requireAskMikeAdminPage/);
  assert.doesNotMatch(list, /\/api\/crm|\/api\/collections/);

  const detail = read("app/admin/tenants/[id]/page.tsx");
  assert.match(detail, /adminTenantApiPath/);
  assert.match(detail, /pending \? "Saving…" : "Save"/);
  assert.match(detail, /admin-tenant-edit-slug/);
  assert.match(detail, /admin-tenant-edit-tag/);
  assert.match(detail, /title="Save failed"/);
  assert.match(detail, /Company tag can change only when this/);
  assert.doesNotMatch(detail, /cannot change here/);
  assert.match(detail, /Deactivate/);
  assert.match(detail, /Delete tenant/);
  assert.match(detail, /confirmId/);
  assert.doesNotMatch(detail, /AskMikeAdminChrome|requireAskMikeAdminPage/);
  assert.doesNotMatch(detail, /\/api\/crm|\/api\/collections/);

  const listApi = read("app/api/admin/tenants/route.ts");
  assert.match(listApi, /requireAskMikeAdminApi/);
  assert.match(listApi, /askMikeAdminActor/);
  assert.match(listApi, /createManagedTenant/);
  assert.doesNotMatch(listApi, /requireMasterSession|requireAdminMasterApi|adminGate/);

  const detailApi = read("app/api/admin/tenants/[id]/route.ts");
  assert.match(detailApi, /requireAskMikeAdminApi/);
  assert.match(detailApi, /updateManagedTenant/);
  assert.match(detailApi, /probeTagKeyedFootprint/);
  assert.match(detailApi, /setManagedTenantActive/);
  assert.match(detailApi, /export async function DELETE/);
  assert.match(detailApi, /deleteManagedTenant/);
  assert.match(detailApi, /parseTenantDeleteConfirm/);
  assert.doesNotMatch(detailApi, /requireMasterSession|requireAdminMasterApi|adminGate/);

  const layout = read("app/admin/layout.tsx");
  assert.match(layout, /requireAskMikeAdminPage/);
  assert.match(layout, /AskMikeAdminChrome/);
});
