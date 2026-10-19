import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  isExcludedSelectTenantApi,
  SELECT_TENANT_UNAVAILABLE_PATH,
  shouldRedirectToTenantPicker,
} from "./selectTenantRedirect";

test("403 Select a tenant on /api/* redirects once; other 403s and auth/admin are ignored", function () {
  assert.equal(
    shouldRedirectToTenantPicker({ url: "/api/kpis", status: 403, error: "Select a tenant" }),
    true
  );
  assert.equal(
    shouldRedirectToTenantPicker({ url: "https://app.local/api/kpis", status: 403, error: "Select a tenant" }),
    true
  );
  assert.equal(
    shouldRedirectToTenantPicker({ url: "/api/kpis", status: 403, error: "Forbidden" }),
    false
  );
  assert.equal(
    shouldRedirectToTenantPicker({ url: "/api/kpis", status: 401, error: "Select a tenant" }),
    false
  );
  assert.equal(
    shouldRedirectToTenantPicker({ url: "/api/auth/session", status: 403, error: "Select a tenant" }),
    false
  );
  assert.equal(
    shouldRedirectToTenantPicker({ url: "/api/admin/tenants", status: 403, error: "Select a tenant" }),
    false
  );
  assert.equal(isExcludedSelectTenantApi("/api/auth/select-tenant"), true);
  assert.equal(isExcludedSelectTenantApi("/api/admin/users"), true);
  assert.equal(SELECT_TENANT_UNAVAILABLE_PATH, "/login/select-tenant?reason=tenant-unavailable");
});

test("AppShell installs the 403 Select a tenant hook", function () {
  const shell = readFileSync(join(process.cwd(), "app/components/AppShell.tsx"), "utf8");
  const watch = readFileSync(join(process.cwd(), "app/components/TenantUnavailableWatch.tsx"), "utf8");
  assert.match(shell, /TenantUnavailableWatch/);
  assert.match(watch, /shouldRedirectToTenantPicker/);
  assert.match(watch, /SELECT_TENANT_UNAVAILABLE_PATH/);
  assert.match(watch, /redirected/);
});

test("picker skips bounce when reason is set, uses live list, and empty state signs out", function () {
  const src = readFileSync(join(process.cwd(), "app/login/select-tenant/page.tsx"), "utf8");
  assert.match(src, /!reason/);
  assert.match(src, /router\.replace\("\/"\)/);
  assert.match(src, /TENANT_FILTER_LIST_PATH/);
  assert.match(src, /parseAuthTenantsPayload/);
  assert.doesNotMatch(src, /tenantsFromSession/);
  assert.match(src, /No active companies, sign out/);
  assert.match(src, /signOut/);
});
