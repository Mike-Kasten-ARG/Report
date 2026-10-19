import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deletedTenantNotice, parseDeletedTenantTag } from "../../lib/auth/tenantMaster";

test("delete navigates with ?deleted= tag and list shows then strips it", function () {
  const detail = readFileSync(join(process.cwd(), "app/admin/tenants/[id]/page.tsx"), "utf8");
  const list = readFileSync(join(process.cwd(), "app/admin/tenants/page.tsx"), "utf8");
  assert.match(detail, /\?deleted=" \+ encodeURIComponent/);
  assert.match(list, /parseDeletedTenantTag/);
  assert.match(list, /deletedTenantNotice/);
  assert.match(list, /router\.replace\("\/admin\/tenants"\)/);
  assert.equal(parseDeletedTenantTag("<img src=x>"), null);
  assert.equal(parseDeletedTenantTag("ss"), "ss");
  assert.equal(deletedTenantNotice("ss"), "Tenant ss deleted.");
});
