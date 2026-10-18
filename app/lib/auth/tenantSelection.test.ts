import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  FORBIDDEN_TENANT,
  SELECT_TENANT_API_PATH,
  canSelectAllTenants,
  matchMembershipTenantSelection,
  requestedSelectTenantValue,
  sanitizeJwtTenantSelection,
  validateSelectTenantRequest,
} from "./tenantSelection";

const CPG = "11111111-1111-1111-1111-111111111111";
const BF = "22222222-2222-2222-2222-222222222222";
const YB = "33333333-3333-3333-3333-333333333333";
const FOREIGN = "99999999-9999-9999-9999-999999999999";

const MEMBERSHIPS = [
  { tenantId: CPG, tenantCompanyTag: "cpg" },
  { tenantId: BF, companyTag: "bf" },
];

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("select-tenant matches a membership uuid or company tag", function () {
  assert.deepEqual(matchMembershipTenantSelection(CPG, MEMBERSHIPS), { tenantId: CPG, tag: "cpg" });
  assert.deepEqual(matchMembershipTenantSelection("cpg", MEMBERSHIPS), { tenantId: CPG, tag: "cpg" });
  assert.deepEqual(matchMembershipTenantSelection("BF", MEMBERSHIPS), { tenantId: BF, tag: "bf" });
  assert.equal(matchMembershipTenantSelection(FOREIGN, MEMBERSHIPS), null);
  assert.equal(matchMembershipTenantSelection("yb", MEMBERSHIPS), null);
});

test("select-tenant server validation 403s a uuid or tag outside memberships", function () {
  const uuidTamper = validateSelectTenantRequest({
    requested: FOREIGN,
    memberships: MEMBERSHIPS,
  });
  assert.equal(uuidTamper.ok, false);
  if (!uuidTamper.ok) {
    assert.equal(uuidTamper.status, 403);
    assert.equal(uuidTamper.error, FORBIDDEN_TENANT);
    assert.equal(uuidTamper.error, "Forbidden tenant");
  }

  const tagTamper = validateSelectTenantRequest({
    requested: "yb",
    memberships: MEMBERSHIPS,
  });
  assert.equal(tagTamper.ok, false);
  if (!tagTamper.ok) {
    assert.equal(tagTamper.status, 403);
    assert.equal(tagTamper.error, "Forbidden tenant");
  }

  const okUuid = validateSelectTenantRequest({ requested: CPG, memberships: MEMBERSHIPS });
  assert.equal(okUuid.ok, true);
  if (okUuid.ok) {
    assert.equal(okUuid.tenantSelection, CPG);
    assert.equal(okUuid.tenantId, CPG);
  }

  const okTag = validateSelectTenantRequest({ requested: "bf", memberships: MEMBERSHIPS });
  assert.equal(okTag.ok, true);
  if (okTag.ok) {
    assert.equal(okTag.tenantId, BF);
    assert.equal(okTag.tenantSelection, BF);
  }
});

test("select-tenant route returns Forbidden tenant before any update()", function () {
  const route = read("app/api/auth/select-tenant/route.ts");
  const page = read("app/login/select-tenant/page.tsx");
  assert.equal(SELECT_TENANT_API_PATH, "/api/auth/select-tenant");
  assert.match(route, /validateSelectTenantRequest/);
  assert.match(route, /Forbidden tenant/);
  assert.match(route, /status: 403/);
  assert.doesNotMatch(route, /\.update\(/);
  assert.doesNotMatch(route, /update\(\s*\{/);
  assert.match(page, /SELECT_TENANT_API_PATH/);
  assert.match(page, /tenantSelection/);
  const fetchAt = page.indexOf("fetch(SELECT_TENANT_API_PATH");
  const updateAt = page.indexOf("await update(");
  assert.ok(fetchAt >= 0, "select-tenant page POSTs the server route");
  assert.ok(updateAt > fetchAt, "update() runs only after the server route");
  assert.match(page, /if \(!res\.ok\)/);
});

test("jwt update ignores tenantSelection that is not all or a membership uuid", function () {
  assert.equal(sanitizeJwtTenantSelection("all", [CPG, BF], CPG), "all");
  assert.equal(sanitizeJwtTenantSelection(BF, [CPG, BF], CPG), BF);
  assert.equal(sanitizeJwtTenantSelection(FOREIGN, [CPG, BF], CPG), CPG, "foreign uuid keeps previous");
  assert.equal(sanitizeJwtTenantSelection("yb", [CPG, BF, YB], CPG), CPG, "tag is ignored");
  assert.equal(sanitizeJwtTenantSelection("cpg", [CPG, BF], CPG), CPG, "tag is not a jwt selection");
  assert.equal(sanitizeJwtTenantSelection("not-a-uuid", [CPG], CPG), CPG);
  assert.equal(sanitizeJwtTenantSelection("", [CPG], CPG), CPG);
  assert.equal(
    sanitizeJwtTenantSelection("all", [CPG], CPG),
    CPG,
    "single-membership forged all keeps previous"
  );
  assert.equal(
    sanitizeJwtTenantSelection("all", [CPG, BF], CPG, { isMaster: true }),
    CPG,
    "Master forged all keeps previous"
  );
  assert.equal(
    sanitizeJwtTenantSelection(YB, [CPG, BF], CPG, { isMaster: true }),
    YB,
    "Master may select a uuid that is not in memberships"
  );
  assert.equal(
    sanitizeJwtTenantSelection("all", [CPG, BF], CPG, { forceDemo: true }),
    CPG,
    "Demo forged all keeps previous"
  );
  assert.equal(canSelectAllTenants({ membershipCount: 2 }), true);
  assert.equal(canSelectAllTenants({ membershipCount: 1 }), false);
  assert.equal(canSelectAllTenants({ membershipCount: 2, isMaster: true }), false);
  assert.equal(canSelectAllTenants({ membershipCount: 2, forceDemo: true }), false);
});

test("Master plus forged all is 403 on select-tenant", function () {
  const denied = validateSelectTenantRequest({
    requested: "all",
    memberships: MEMBERSHIPS,
    isMaster: true,
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) {
    assert.equal(denied.status, 403);
    assert.equal(denied.error, FORBIDDEN_TENANT);
  }
  const demoDenied = validateSelectTenantRequest({
    requested: "all",
    memberships: MEMBERSHIPS,
    forceDemo: true,
  });
  assert.equal(demoDenied.ok, false);
  const singleDenied = validateSelectTenantRequest({
    requested: "all",
    memberships: [{ tenantId: CPG, tenantCompanyTag: "cpg" }],
  });
  assert.equal(singleDenied.ok, false);
  const route = read("app/api/auth/select-tenant/route.ts");
  assert.match(route, /requested\.toLowerCase\(\) !== "all"/);
});

test("middleware lets all past the select-tenant gate only for multi non-Master non-Demo", function () {
  const mw = read("middleware.ts");
  assert.match(mw, /allowedTenantIds\.length > 1/);
  assert.match(mw, /!isMaster/);
  assert.match(mw, /!forceDemo/);
  assert.match(mw, /allowAllTenants/);
  assert.doesNotMatch(mw, /!tenantId && tenantSelection\.toLowerCase\(\) !== "all"/);
});

test("auth.ts jwt callback sanitizes tenantSelection on trigger===update", function () {
  const auth = read("auth.ts");
  assert.match(auth, /sanitizeJwtTenantSelection/);
  assert.match(auth, /trigger === "update"/);
  assert.match(auth, /tenantSelection/);
  assert.match(auth, /isMaster:\s*isMaster/);
  assert.match(auth, /forceDemo:\s*forceDemo/);
});

test("requestedSelectTenantValue reads tenantSelection, tenantId, tenant, or tag", function () {
  assert.equal(requestedSelectTenantValue({ tenantSelection: "cpg" }), "cpg");
  assert.equal(requestedSelectTenantValue({ tenantId: CPG }), CPG);
  assert.equal(requestedSelectTenantValue({ tenant: "bf" }), "bf");
  assert.equal(requestedSelectTenantValue({ companyTag: "yb" }), "yb");
  assert.equal(requestedSelectTenantValue(null), "");
});
