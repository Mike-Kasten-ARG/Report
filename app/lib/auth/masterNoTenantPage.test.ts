import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  MASTER_NO_TENANT_PAGE_EXEMPTIONS,
  allowsMasterNoTenantPage,
} from "./masterNoTenantPage";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function noTenantMasterRedirectsToSelectTenant(path: string): boolean {
  return !allowsMasterNoTenantPage({ isMaster: true, path: path });
}

test("no-tenant Master can open exact /profile and other pages still redirect", function () {
  assert.equal(allowsMasterNoTenantPage({ isMaster: true, path: "/profile" }), true);
  assert.equal(allowsMasterNoTenantPage({ isMaster: true, path: "/profile/" }), true);
  assert.equal(noTenantMasterRedirectsToSelectTenant("/profile"), false);

  const stillRedirect = ["/profiles", "/profile/x", "/admin", "/", "/invoice-dash/overview"];
  for (let i = 0; i < stillRedirect.length; i++) {
    assert.equal(
      allowsMasterNoTenantPage({ isMaster: true, path: stillRedirect[i] }),
      false,
      stillRedirect[i] + " must still redirect"
    );
    assert.equal(noTenantMasterRedirectsToSelectTenant(stillRedirect[i]), true, stillRedirect[i]);
  }

  assert.equal(allowsMasterNoTenantPage({ isMaster: false, path: "/profile" }), false);
  assert.equal(allowsMasterNoTenantPage({ isMaster: 1, path: "/profile" }), false);
  assert.equal(allowsMasterNoTenantPage({ isMaster: "true", path: "/profile" }), false);
});

test("exemption list is locked to exact /profile; middleware uses it without a prefix wildcard", function () {
  assert.equal(MASTER_NO_TENANT_PAGE_EXEMPTIONS.length, 1);
  assert.deepEqual(MASTER_NO_TENANT_PAGE_EXEMPTIONS, ["/profile"]);

  const helper = read("app/lib/auth/masterNoTenantPage.ts");
  assert.match(helper, /MASTER_NO_TENANT_PAGE_EXEMPTIONS\[i\] === path/);
  assert.doesNotMatch(helper, /startsWith\("\/profile"\)/);
  assert.doesNotMatch(helper, /path\.startsWith\(/);

  const mw = read("middleware.ts");
  assert.match(mw, /allowsMasterNoTenantPage/);
  assert.match(mw, /isMaster:\s*isMaster/);
  assert.match(mw, /path:\s*path/);
  assert.doesNotMatch(mw, /startsWith\("\/profile"\)/);
  assert.match(mw, /!tenantId && !allowAllTenants && !masterNoTenantPage/);
  assert.match(mw, /redirectTo\(req, "\/login\/select-tenant"\)/);
});
