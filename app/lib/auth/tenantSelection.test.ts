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
  switchSessionTenant,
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
  const helper = read("app/lib/auth/tenantSelection.ts");
  assert.equal(SELECT_TENANT_API_PATH, "/api/auth/select-tenant");
  assert.match(route, /validateSelectTenantRequest/);
  assert.match(route, /Forbidden tenant/);
  assert.match(route, /status: 403/);
  assert.doesNotMatch(route, /\.update\(/);
  assert.doesNotMatch(route, /update\(\s*\{/);
  assert.match(page, /switchSessionTenant/);
  assert.match(page, /tenantSelection/);
  assert.doesNotMatch(page, /fetch\(SELECT_TENANT_API_PATH/);
  const switchAt = page.indexOf("switchSessionTenant");
  const navAt = page.indexOf("router.replace(withCurrentYearFilter(href))");
  assert.ok(switchAt >= 0, "select-tenant page uses switchSessionTenant");
  assert.ok(navAt > switchAt, "navigation runs only after switchSessionTenant");
  assert.match(page, /if \(!switched\.ok\)/);
  const postAt = helper.indexOf("fetchFn(SELECT_TENANT_API_PATH");
  const updateAt = helper.indexOf("await opts.updateSession");
  assert.ok(postAt >= 0, "helper POSTs the server route");
  assert.ok(updateAt > postAt, "updateSession runs only after the server route");
  assert.match(helper, /if \(!res\.ok\)/);
});

test("switchSessionTenant POSTs select-tenant then updates session before returning", async function () {
  const calls: Array<{ type: string }> = [];
  const fetchImpl = async function (url: string | URL | Request, init?: RequestInit) {
    calls.push({ type: "fetch" });
    assert.equal(String(url), SELECT_TENANT_API_PATH);
    assert.equal(init && init.method, "POST");
    assert.equal(JSON.parse(String(init && init.body)).tenantSelection, YB);
    return {
      ok: true,
      status: 200,
      json: async function () {
        return { tenantId: YB, tenantSelection: YB };
      },
    } as Response;
  };
  const updateSession = async function (payload: { tenantId: string; tenantSelection: string }) {
    calls.push({ type: "update" });
    assert.deepEqual(payload, { tenantId: YB, tenantSelection: YB });
  };

  const master = await switchSessionTenant({
    nextId: YB,
    isMaster: true,
    updateSession: updateSession,
    fetchImpl: fetchImpl as typeof fetch,
  });
  assert.equal(master.ok, true);
  if (master.ok) {
    assert.equal(master.tenantId, YB);
    assert.equal(master.tenantSelection, YB);
    assert.equal(master.urlTenant, "", "Master strips ?tenant=");
  }
  assert.deepEqual(
    calls.map(function (c) {
      return c.type;
    }),
    ["fetch", "update"]
  );

  calls.length = 0;
  const member = await switchSessionTenant({
    nextId: YB,
    isMaster: false,
    updateSession: updateSession,
    fetchImpl: fetchImpl as typeof fetch,
  });
  assert.equal(member.ok, true);
  if (member.ok) {
    assert.equal(member.urlTenant, YB, "non-Master keeps ?tenant=");
  }

  calls.length = 0;
  const deniedFetch = async function () {
    calls.push({ type: "fetch" });
    return {
      ok: false,
      status: 403,
      json: async function () {
        return { error: FORBIDDEN_TENANT };
      },
    } as Response;
  };
  const denied = await switchSessionTenant({
    nextId: YB,
    isMaster: true,
    updateSession: updateSession,
    fetchImpl: deniedFetch as typeof fetch,
  });
  assert.equal(denied.ok, false);
  assert.deepEqual(
    calls.map(function (c) {
      return c.type;
    }),
    ["fetch"],
    "403 does not call updateSession"
  );

  calls.length = 0;
  const allFetch = async function (url: string | URL | Request, init?: RequestInit) {
    calls.push({ type: "fetch" });
    assert.equal(String(url), SELECT_TENANT_API_PATH);
    assert.equal(JSON.parse(String(init && init.body)).tenantSelection, "all");
    return {
      ok: true,
      status: 200,
      json: async function () {
        return { tenantId: null, tenantSelection: "all" };
      },
    } as Response;
  };
  const allUpdate = async function (payload: { tenantId: string; tenantSelection: string }) {
    calls.push({ type: "update" });
    assert.deepEqual(payload, { tenantId: "", tenantSelection: "all" });
  };
  const all = await switchSessionTenant({
    nextId: "all",
    isMaster: false,
    updateSession: allUpdate,
    fetchImpl: allFetch as typeof fetch,
  });
  assert.equal(all.ok, true);
  if (all.ok) {
    assert.equal(all.urlTenant, "");
    assert.equal(all.tenantSelection, "all");
  }
  assert.deepEqual(
    calls.map(function (c) {
      return c.type;
    }),
    ["fetch", "update"]
  );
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
