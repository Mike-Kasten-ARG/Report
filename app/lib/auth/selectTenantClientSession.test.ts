import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  SELECT_TENANT_PATH,
  SELECT_TENANT_SESSION_RELOAD_KEY,
  selectTenantClientSessionPlan,
  sessionProviderMountKey,
} from "./selectTenantClientSession";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("SessionProvider remounts when leaving /login so select-tenant can fetch the session", function () {
  assert.equal(sessionProviderMountKey("/login"), "login-form");
  assert.equal(sessionProviderMountKey("/login/select-tenant"), "app");
  assert.equal(sessionProviderMountKey("/login/continue"), "app");
  assert.equal(sessionProviderMountKey("/"), "app");
  assert.notEqual(sessionProviderMountKey("/login"), sessionProviderMountKey("/login/select-tenant"));

  const shell = read("app/components/AppShell.tsx");
  assert.match(shell, /sessionProviderMountKey\(pathname\)/);
  assert.match(shell, /key=\{mountKey\}/);
  assert.match(shell, /LOGIN_FORM_SESSION_PROVIDER_PROPS/);
  assert.match(shell, /session:\s*null/);
});

test("select-tenant hard-reloads once on stale unauthenticated instead of looping to /login", function () {
  assert.equal(selectTenantClientSessionPlan({ status: "loading", alreadyReloaded: false }), "none");
  assert.equal(selectTenantClientSessionPlan({ status: "authenticated", alreadyReloaded: false }), "none");
  assert.equal(
    selectTenantClientSessionPlan({ status: "unauthenticated", alreadyReloaded: false }),
    "hard-reload"
  );
  assert.equal(
    selectTenantClientSessionPlan({ status: "unauthenticated", alreadyReloaded: true }),
    "go-login"
  );

  const page = read("app/login/select-tenant/page.tsx");
  assert.match(page, /selectTenantClientSessionPlan/);
  assert.match(page, /SELECT_TENANT_SESSION_RELOAD_KEY/);
  assert.match(page, /window\.location\.replace\(SELECT_TENANT_PATH\)/);
  assert.doesNotMatch(page, /if \(status === "unauthenticated"\) \{\s*router\.replace\("\/login"\)/);
  assert.equal(SELECT_TENANT_PATH, "/login/select-tenant");
  assert.equal(SELECT_TENANT_SESSION_RELOAD_KEY, "askmike-select-tenant-session-reload");
});
