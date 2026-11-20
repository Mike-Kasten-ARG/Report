import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  crmTenantMatchers,
  joinTenantEq,
  nteJoinAny,
  nteTenantMatchers,
  resolveCrmPredictTenants,
  resolveCrmTenantId,
  requireNteTenantMatchers,
} from "./accountsModel";
import { CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "./accountsRoutes";
import {
  crmAccountsTenantId,
  crmApiAuthErrorMessage,
  crmCompanyTagForOverride,
  crmExplicitTenantMatchesSession,
  crmMasterMembershipTenantId,
  crmPageCombinedDenied,
  crmPageDenied,
  crmPageSelectTenantDenied,
  crmRequestTenantSelector,
  PICK_ONE_COMPANY,
  requireCrmAccountsApi,
  resolveCrmPageContext,
  shouldBlockLegacyCombined,
} from "./accountsAuth";
import { crmAskPredictScope, crmAskRequireTenant } from "./askTools";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_CODE, TENANT_NOT_IN_MEMBERSHIPS } from "../tenantScopeConstants";
import { setSessionAuthForTests, TenantAuthError } from "../auth/sessionTenant";
import { runWithFindActiveTenantForTests, setFindActiveTenantForTests } from "../auth/activeSessionTenant";
import { setTenantScopeReadersForTests } from "../tenant-scope";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

const SUP_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const YB_SESSION = {
  tenantId: CRM_YB_TENANT_ID,
  tenantCompanyTag: "YB",
};

test.afterEach(function () {
  setSessionAuthForTests(null);
  setFindActiveTenantForTests(null);
  setTenantScopeReadersForTests(null);
});

test("resolveCrmTenantId no longer falls back to the YB tenant", function () {
  assert.equal(resolveCrmTenantId(), null);
  assert.equal(resolveCrmTenantId({}), null);
  assert.equal(resolveCrmTenantId({ tenantId: "" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "   " }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "not-a-uuid" }), null);
  assert.equal(resolveCrmTenantId({ tenantCompanyTag: "sup" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "cpg", tenantCompanyTag: "cpg" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: CRM_YB_TENANT_ID }), CRM_YB_TENANT_ID);
  assert.equal(resolveCrmTenantId({ tenantCompanyTag: CRM_YB_COMPANY_TAG }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "", tenantCompanyTag: "yb" }), null);
  assert.equal(resolveCrmTenantId(YB_SESSION), CRM_YB_TENANT_ID);
  assert.equal(resolveCrmTenantId({ tenantId: SUP_ID, tenantCompanyTag: "sup" }), SUP_ID);
  const model = read("app/lib/crm/accountsModel.ts");
  assert.match(model, /if \(!tenantId\) return null/);
  assert.match(model, /tag === CRM_YB_COMPANY_TAG \|\| tenantId\.toLowerCase\(\) === CRM_YB_COMPANY_TAG/);
});

test("CRM API auth denies an empty or invalid tenant instead of defaulting to YB", function () {
  const auth = read("app/lib/crm/accountsAuth.ts");
  assert.match(auth, /resolveCrmTenantId/);
  assert.match(auth, /TenantAuthError/);
  assert.match(auth, /Select a tenant/);
  assert.match(auth, /status: 403/);
  assert.doesNotMatch(auth, /CRM_YB_TENANT_ID/);
  const activity = read("app/lib/crm/activityAuth.ts");
  assert.match(activity, /if \(!tenantId\)/);
  assert.match(activity, /Select a tenant/);
});

test("opportunity variance uses requireApiSessionTenant and never falls back to YB", function () {
  const src = read("app/api/crm/opportunities/variance/route.ts");
  assert.match(src, /requireApiSessionTenant/);
  assert.match(src, /requireCrmAccountsApi/);
  assert.match(src, /Select a tenant/);
  assert.doesNotMatch(src, /companyTagFromSession/);
  assert.doesNotMatch(src, /CRM_YB_COMPANY_TAG/);
  assert.doesNotMatch(src, /from ["'].*auth["']/);
});

test("CRM Ask tools deny when no tenant resolves", function () {
  const missing = crmAskRequireTenant({
    companyTag: null,
    tenantId: "",
    scope: { role: "master", salesmanKeys: null, customerNums: null },
    crmProductAllowed: true,
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.ok === false && missing.error, "Select a tenant");

  const yb = crmAskRequireTenant({
    companyTag: "yb",
    tenantId: "t1",
    scope: { role: "master", salesmanKeys: null, customerNums: null },
    crmProductAllowed: true,
  });
  assert.equal(yb.ok, true);
  assert.equal(yb.ok && yb.tenantId, CRM_YB_TENANT_ID);
});

test("get_crm_predictions is scoped in combined mode and empty tags deny", function () {
  const empty = resolveCrmPredictTenants({ companyTag: null, tenantTags: [], tenantIds: [] });
  assert.equal(empty.ok, false);
  assert.equal(empty.ok === false && empty.error, PICK_ONE_TENANT);

  const missing = resolveCrmPredictTenants({ companyTag: null });
  assert.equal(missing.ok, false);
  assert.equal(missing.ok === false && missing.error, PICK_ONE_TENANT);

  const combinedMany = resolveCrmPredictTenants({
    companyTag: null,
    tenantTags: ["yb", "sup"],
    tenantIds: [CRM_YB_TENANT_ID, SUP_ID],
  });
  assert.equal(combinedMany.ok, false);
  assert.equal(combinedMany.ok === false && combinedMany.error, PICK_ONE_TENANT);

  const combinedYb = resolveCrmPredictTenants({
    companyTag: null,
    tenantTags: ["yb"],
    tenantIds: [CRM_YB_TENANT_ID],
  });
  assert.equal(combinedYb.ok, true);
  assert.equal(combinedYb.ok && combinedYb.tenantId, CRM_YB_TENANT_ID);
  assert.deepEqual(combinedYb.ok && combinedYb.tenantTags, ["yb"]);

  const combinedSup = resolveCrmPredictTenants({
    companyTag: null,
    tenantTags: ["sup"],
    tenantIds: [SUP_ID],
  });
  assert.equal(combinedSup.ok, true);
  assert.equal(combinedSup.ok && combinedSup.tenantId, SUP_ID);
  assert.notEqual(combinedSup.ok && combinedSup.tenantId, CRM_YB_TENANT_ID);

  const askEmpty = crmAskPredictScope({
    companyTag: null,
    tenantId: CRM_YB_TENANT_ID,
    tenantScope: {
      mode: "combined",
      tenants: [],
      tenantIds: [],
      tenantTags: [],
      salesmanByTenant: {},
      demo: false,
      cacheKey: "empty",
      primary: { id: "", tag: "", name: "" },
    },
    scope: { role: "master", salesmanKeys: null, customerNums: null },
    crmProductAllowed: true,
  });
  assert.equal(askEmpty.ok, false);
  assert.equal(askEmpty.ok === false && askEmpty.error, PICK_ONE_TENANT);

  const tools = read("app/lib/crm/askTools.ts");
  assert.match(tools, /crmAskPredictScope/);
  assert.match(tools, /tenantTags: predictScope\.tenantTags/);
  assert.doesNotMatch(tools, /companyTag:\s*ctx\.companyTag,\s*tenantId:\s*gated\.tenantId/);
});

test("tsx is pinned to 4.19.2 so test module mocks keep working", function () {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.devDependencies.tsx, "4.19.2");
  const pin = read("scripts/run-tests.mjs");
  assert.match(pin, /export const TSX_PIN = "tsx@4.19.2"/);
});

test("crmTenantMatchers is UUID-only and empty denies; nte matchers may include tags", function () {
  assert.deepEqual(crmTenantMatchers(""), []);
  assert.deepEqual(crmTenantMatchers("yb"), []);
  assert.deepEqual(crmTenantMatchers(CRM_YB_TENANT_ID), [CRM_YB_TENANT_ID]);
  assert.deepEqual(nteTenantMatchers(CRM_YB_TENANT_ID), [CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]);
  assert.deepEqual(nteTenantMatchers(BF_ID, "yb"), [BF_ID]);
  assert.deepEqual(nteTenantMatchers(BF_ID, "bf"), [BF_ID, "bf"]);
  assert.deepEqual(nteTenantMatchers(CRM_YB_TENANT_ID, "yb"), [CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]);
  const model = read("app/lib/crm/accountsModel.ts");
  assert.match(model, /if \(!id \|\| !isCrmTenantUuid\(id\)\) return \[\];/);
  assert.match(model, /export function nteTenantMatchers/);
  assert.match(model, /if \(resolved === CRM_YB_TENANT_ID && out\.indexOf\(CRM_YB_COMPANY_TAG\) < 0\)/);
  const accounts = read("app/lib/crm/accounts.ts");
  assert.match(accounts, /nteTenantMatchers\(opts\.tenantId, opts\.companyTag\)/);
});

test("account variance and meeting-prep use the session company tag and never YB fallback", function () {
  const variance = read("app/api/crm/accounts/[id]/variance/route.ts");
  const meeting = read("app/api/crm/accounts/[id]/meeting-prep/route.ts");
  assert.match(variance, /gated\.companyTag/);
  assert.match(variance, /Select a tenant/);
  assert.doesNotMatch(variance, /CRM_YB_COMPANY_TAG/);
  assert.doesNotMatch(variance, /requireMasterAdmin/);
  assert.match(meeting, /gated\.companyTag/);
  assert.match(meeting, /Select a tenant/);
  assert.doesNotMatch(meeting, /CRM_YB_COMPANY_TAG/);
  assert.doesNotMatch(meeting, /requireMasterAdmin/);
});

test("requireCrmAccountsApi remaps combined Pick one tenant to Pick one company", function () {
  assert.equal(PICK_ONE_COMPANY, "Pick one company");
  assert.notEqual(PICK_ONE_COMPANY, PICK_ONE_TENANT);
  const combined = new TenantAuthError(400, PICK_ONE_TENANT);
  assert.equal(crmApiAuthErrorMessage(combined), PICK_ONE_COMPANY);
  assert.equal(crmApiAuthErrorMessage(new TenantAuthError(403, "Select a tenant")), "Select a tenant");
  const auth = read("app/lib/crm/accountsAuth.ts");
  assert.match(auth, /getSessionTenant/);
  assert.match(auth, /PICK_ONE_COMPANY/);
  assert.match(auth, /companyTag/);
  assert.doesNotMatch(auth, /CRM_YB_TENANT_ID/);
});

test("assignment and contact override writers persist session tenant UUID, not company tag", function () {
  const store = read("app/lib/crm/assignmentStore.ts");
  const overrides = read("app/lib/crm/contactOverrides.ts");
  assert.match(store, /const tenant = textKey\(opts\.tenantId\)/);
  assert.match(store, /INSERT INTO public\.crm_territories/);
  assert.match(store, /INSERT INTO public\.crm_account_assignments/);
  assert.match(store, /INSERT INTO public\.crm_account_assignment_history/);
  assert.doesNotMatch(store, /out\.push\(tag\)/);
  assert.match(store, /return crmTenantMatchers\(tenantId\)/);
  assert.match(store, /if \(!matchers\.length\) throw new Error\("Select a tenant"\)/);
  assert.match(overrides, /const tenant = text\(opts\.tenantId\)/);
  assert.match(overrides, /INSERT INTO public\.crm_contact_overrides/);
  assert.doesNotMatch(overrides, /companyTag/);
});

test("CRM ?tenant= blank or garbage is 403, not 200 for the session tenant", async function () {
  const blank = crmRequestTenantSelector(new Request("http://local.test/api/crm/quotes?tenant="));
  assert.deepEqual(blank, { present: true, raw: "" });
  const spaces = crmRequestTenantSelector(new Request("http://local.test/api/crm/quotes?tenant=%20"));
  assert.deepEqual(spaces, { present: true, raw: "" });
  const garbage = crmRequestTenantSelector(new Request("http://local.test/api/crm/quotes?tenant=not-a-tenant"));
  assert.deepEqual(garbage, { present: true, raw: "not-a-tenant" });
  const missing = crmRequestTenantSelector(new Request("http://local.test/api/crm/quotes"));
  assert.deepEqual(missing, { present: false, raw: "" });
  assert.equal(
    crmExplicitTenantMatchesSession({ raw: "not-a-tenant", tenantId: BF_ID, companyTag: "bf" }),
    false
  );
  assert.equal(crmExplicitTenantMatchesSession({ raw: "bf", tenantId: BF_ID, companyTag: "bf" }), true);
  assert.equal(crmExplicitTenantMatchesSession({ raw: BF_ID, tenantId: BF_ID, companyTag: "bf" }), true);

  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "u-bf",
        username: "pat",
        isMaster: true,
        tenantId: BF_ID,
        tenantCompanyTag: "bf",
        tenantName: "BF",
        allowedTenantIds: [BF_ID],
        allowedProducts: ["crm"],
      },
    };
  });
  await runWithFindActiveTenantForTests(
    async function (id) {
      if (id !== BF_ID) return null;
      return { id: BF_ID, name: "BF", slug: "bf", company_tag: "bf", active: true };
    },
    async function () {
      const emptyParam = await requireCrmAccountsApi(new Request("http://local.test/api/crm/quotes?tenant="));
      assert.equal(emptyParam.ok, false);
      if (!emptyParam.ok) {
        assert.equal(emptyParam.response.status, 403);
        const body = await emptyParam.response.json();
        assert.equal(body.error, "Select a tenant");
      }
      const bad = await requireCrmAccountsApi(new Request("http://local.test/api/crm/quotes?tenant=not-a-tenant"));
      assert.equal(bad.ok, false);
      if (!bad.ok) {
        assert.equal(bad.response.status, 403);
      }
      const outside = await requireCrmAccountsApi(new Request("http://local.test/api/crm/quotes?tenant=" + CRM_YB_TENANT_ID));
      assert.equal(outside.ok, false);
      if (!outside.ok) {
        assert.equal(outside.response.status, 403);
        const body = await outside.response.json();
        assert.equal(body.error, TENANT_NOT_IN_MEMBERSHIPS);
      }
    }
  );
});

test("crmAccountsTenantId is 403 when session has no tenantId and tag yb", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "master-1",
        username: "master",
        isMaster: true,
        tenantId: "",
        tenantCompanyTag: "yb",
        tenantName: "Hermes Supply",
        allowedProducts: ["crm"],
      },
    };
  });
  await assert.rejects(
    function () {
      return crmAccountsTenantId();
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as InstanceType<typeof TenantAuthError>).status, 403);
      assert.equal((e as InstanceType<typeof TenantAuthError>).message, "Select a tenant");
      return true;
    }
  );
  assert.equal(resolveCrmTenantId({ tenantId: "", tenantCompanyTag: "yb" }), null);
});

test("CRM API empty session tenant is 403 with no YB fallback", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "u-empty",
        username: "pat",
        isMaster: true,
        tenantId: "",
        tenantCompanyTag: "",
        allowedProducts: ["crm"],
      },
    };
  });
  const gated = await requireCrmAccountsApi(new Request("http://local.test/api/crm/quotes"));
  assert.equal(gated.ok, false);
  if (!gated.ok) {
    assert.equal(gated.response.status, 403);
    const body = await gated.response.json();
    assert.equal(body.error, "Select a tenant");
    assert.notEqual(body.error, PICK_ONE_COMPANY);
  }
  assert.equal(resolveCrmTenantId({ tenantId: "", tenantCompanyTag: "" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "", tenantCompanyTag: "yb" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "   " }), null);
  const auth = read("app/lib/crm/accountsAuth.ts");
  assert.doesNotMatch(auth, /CRM_YB_TENANT_ID/);
  assert.match(auth, /crmRequestTenantSelector/);
});

test("every /api/crm route passes the request into the CRM tenant gate", function () {
  const root = join(process.cwd(), "app/api/crm");
  const files: string[] = [];
  function walk(dir: string) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (let i = 0; i < entries.length; i++) {
      const full = join(dir, entries[i].name);
      if (entries[i].isDirectory()) walk(full);
      else if (entries[i].name === "route.ts") files.push(full);
    }
  }
  walk(root);
  assert.ok(files.length >= 20);
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    const gated =
      /requireCrmAccountsApi\(\s*request/.test(src) ||
      /requireCrmActivityApi\(\s*request/.test(src) ||
      /requireCrmCoachingApi\(\s*request/.test(src) ||
      /requireCrmManagerExceptionsApi\(\s*request/.test(src) ||
      /export \{ GET, POST \} from/.test(src);
    assert.equal(gated, true, files[i] + " must pass request into the CRM tenant gate");
  }
});

test("listWarehouseQuotes denies empty tenantId before getCrmSql", function () {
  const src = read("app/lib/crm/quoteTruth.ts");
  assert.match(src, /const matchers = requireNteTenantMatchers\(opts\.tenantId, opts\.companyTag\);/);
  assert.match(src, /export async function listWarehouseQuotes[\s\S]*requireNteTenantMatchers[\s\S]*wrapCrmDb/);
});

test("master ?tenant= is validated against JWT memberships, not only the session tenant", function () {
  assert.equal(
    crmMasterMembershipTenantId({ raw: CRM_YB_TENANT_ID, allowedTenantIds: [BF_ID] }),
    null
  );
  assert.equal(
    crmMasterMembershipTenantId({ raw: CRM_YB_TENANT_ID, allowedTenantIds: [BF_ID, CRM_YB_TENANT_ID] }),
    CRM_YB_TENANT_ID
  );
  assert.equal(crmMasterMembershipTenantId({ raw: "yb", allowedTenantIds: [CRM_YB_TENANT_ID] }), CRM_YB_TENANT_ID);
  assert.equal(crmMasterMembershipTenantId({ raw: "not-a-tenant", allowedTenantIds: [BF_ID] }), null);
  const auth = read("app/lib/crm/accountsAuth.ts");
  assert.match(auth, /crmMasterMembershipTenantId/);
  assert.match(auth, /crmCompanyTagForOverride/);
  assert.match(auth, /allowedTenantIds/);
  assert.doesNotMatch(auth, /companyTag = ""/);
});

test("requireCrmAccountsApi combined non-master is 400 with zero tenant SQL", async function () {
  let lookups = 0;
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "u-multi",
        username: "pat",
        isMaster: false,
        tenantId: BF_ID,
        tenantCompanyTag: "bf",
        tenantName: "BF",
        allowedTenantIds: [BF_ID, CRM_YB_TENANT_ID],
        tenantSelection: "all",
        allowedProducts: ["crm"],
      },
    };
  });
  setFindActiveTenantForTests(async function (id) {
    lookups += 1;
    return { id: id, name: "live", slug: null, company_tag: "x", active: true };
  });
  const gated = await requireCrmAccountsApi(new Request("http://local.test/api/crm/quotes"));
  assert.equal(gated.ok, false);
  if (!gated.ok) {
    assert.equal(gated.response.status, 400);
    const body = await gated.response.json();
    assert.equal(body.error, PICK_ONE_COMPANY);
    assert.equal(body.code, PICK_ONE_TENANT_CODE);
  }
  assert.equal(lookups, 0);
  const auth = read("app/lib/crm/accountsAuth.ts");
  const fn = auth.slice(auth.indexOf("export async function requireCrmAccountsApi"));
  const combinedIdx = fn.indexOf("shouldBlockLegacyCombined");
  const sessionIdx = fn.indexOf("getSessionTenant");
  assert.ok(combinedIdx >= 0 && sessionIdx >= 0 && combinedIdx < sessionIdx);
});

test("master ?tenant= override resolves the live company tag or fail-closes", async function () {
  setFindActiveTenantForTests(async function (id) {
    if (id !== BF_ID) return null;
    return { id: BF_ID, name: "BF", slug: "bf", company_tag: "bf", active: true };
  });
  assert.equal(await crmCompanyTagForOverride(""), null);
  assert.equal(await crmCompanyTagForOverride(BF_ID), "bf");
  assert.equal(await crmCompanyTagForOverride(CRM_YB_TENANT_ID), null);

  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "u-master",
        username: "pat",
        isMaster: true,
        tenantId: BF_ID,
        tenantCompanyTag: "bf",
        tenantName: "BF",
        allowedTenantIds: [BF_ID, CRM_YB_TENANT_ID],
        allowedProducts: ["crm"],
      },
    };
  });
  setFindActiveTenantForTests(async function (id) {
    if (id !== BF_ID) return null;
    return { id: BF_ID, name: "BF", slug: "bf", company_tag: "bf", active: true };
  });
  const missingLive = await requireCrmAccountsApi(
    new Request("http://local.test/api/crm/quotes?tenant=" + CRM_YB_TENANT_ID)
  );
  assert.equal(missingLive.ok, false);
  if (!missingLive.ok) {
    assert.equal(missingLive.response.status, 403);
    const body = await missingLive.response.json();
    assert.equal(body.error, "Select a tenant");
  }
});

test("follow-up audit and book tag helpers only map the locked YB tenant", function () {
  const store = read("app/lib/crm/followUpCompleteStore.ts");
  assert.match(store, /const yb = resolveCrmTenantId\(\{ tenantId: resolved, tenantCompanyTag: resolved \}\)/);
  assert.match(store, /if \(yb === CRM_YB_TENANT_ID\) return CRM_YB_TENANT_ID/);
  const roles = read("app/lib/auth/crmRoles.ts");
  assert.match(roles, /from "\.\.\/crm\/accountsRoutes"/);
  assert.match(
    roles,
    /if \(tenantId === CRM_YB_TENANT_ID \|\| tenantId\.toLowerCase\(\) === CRM_YB_COMPANY_TAG\) return CRM_YB_COMPANY_TAG/
  );
});

test("CRM pages deny All mode for non-masters with zero tenant SQL", async function () {
  let lookups = 0;
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "u-multi",
        username: "pat",
        isMaster: false,
        tenantId: BF_ID,
        tenantCompanyTag: "bf",
        tenantName: "BF",
        allowedTenantIds: [BF_ID, CRM_YB_TENANT_ID],
        tenantSelection: "all",
        allowedProducts: ["crm"],
      },
    };
  });
  setFindActiveTenantForTests(async function (id) {
    lookups += 1;
    return { id: id, name: "live", slug: null, company_tag: "x", active: true };
  });
  assert.equal(await crmPageCombinedDenied(), true);
  await assert.rejects(resolveCrmPageContext, /Pick one tenant/);
  assert.equal(lookups, 0);
  assert.equal(
    shouldBlockLegacyCombined({
      isMaster: false,
      forceDemo: false,
      demoMode: false,
      username: "pat",
      tenantSelection: "all",
      allowedTenantIds: [BF_ID, CRM_YB_TENANT_ID],
    }),
    true
  );
});

test("CRM page All-mode deny leaves masters unchanged", function () {
  assert.equal(
    shouldBlockLegacyCombined({
      isMaster: true,
      forceDemo: false,
      demoMode: false,
      username: "pat",
      tenantSelection: "all",
      allowedTenantIds: [BF_ID, CRM_YB_TENANT_ID],
    }),
    false
  );
  assert.equal(
    shouldBlockLegacyCombined({
      isMaster: false,
      forceDemo: false,
      demoMode: false,
      username: "pat",
      tenantSelection: BF_ID,
      allowedTenantIds: [BF_ID, CRM_YB_TENANT_ID],
    }),
    false
  );
});

test("every /crm server page denies All mode before CRM SQL", function () {
  const root = join(process.cwd(), "app/crm");
  const files: string[] = [];
  function walk(dir: string) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (let i = 0; i < entries.length; i++) {
      const full = join(dir, entries[i].name);
      if (entries[i].isDirectory()) walk(full);
      else if (entries[i].name === "page.tsx") files.push(full);
    }
  }
  walk(root);
  assert.ok(files.length >= 10);
  const skipped: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    if (/^export default function \w+.*\{\s*redirect\(/m.test(src) || /redirect\(/.test(src) && !/crmPageDenied/.test(src)) {
      skipped.push(files[i]);
      continue;
    }
    assert.match(src, /crmPageDenied/, files[i] + " must deny All mode / no tenant before CRM SQL");
    assert.match(src, /CrmPageAccessNotice/, files[i] + " must show the CRM access notice");
  }
  assert.ok(skipped.length >= 1);
  const home = read("app/crm/page.tsx");
  const homeDenied = home.indexOf("crmPageDenied");
  const homeLoad = home.indexOf("loadCrmHomepage");
  assert.ok(homeDenied >= 0 && homeLoad >= 0 && homeDenied < homeLoad);
  const auth = read("app/lib/crm/accountsAuth.ts");
  const resolveFn = auth.slice(auth.indexOf("export async function resolveCrmPageContext"));
  assert.ok(resolveFn.indexOf("crmPageSelectTenantDenied") < resolveFn.indexOf("crmPageCombinedDenied"));
  assert.ok(resolveFn.indexOf("crmPageCombinedDenied") < resolveFn.indexOf("crmAccountsTenantId"));
});

test("no-tenant Master CRM page and API are Select a tenant, not Forbidden, with no data", async function () {
  let lookups = 0;
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "master-1",
        username: "master",
        isMaster: true,
        tenantId: "",
        tenantCompanyTag: "",
        allowedProducts: ["crm"],
      },
    };
  });
  setFindActiveTenantForTests(async function () {
    lookups += 1;
    return { id: "x", name: "x", slug: null, company_tag: "x", active: true };
  });
  assert.equal(await crmPageSelectTenantDenied(), true);
  assert.equal(await crmPageDenied(), true);
  assert.equal(await crmPageCombinedDenied(), false);
  await assert.rejects(
    function () {
      return resolveCrmPageContext();
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as InstanceType<typeof TenantAuthError>).status, 403);
      assert.equal((e as InstanceType<typeof TenantAuthError>).message, "Select a tenant");
      assert.notEqual((e as InstanceType<typeof TenantAuthError>).message, "Forbidden");
      return true;
    }
  );
  const gated = await requireCrmAccountsApi(new Request("http://local.test/api/crm/quotes"));
  assert.equal(gated.ok, false);
  if (!gated.ok) {
    assert.equal(gated.response.status, 403);
    const body = await gated.response.json();
    assert.equal(body.error, "Select a tenant");
    assert.notEqual(body.error, "Forbidden");
  }
  assert.equal(lookups, 0);

  const notice = read("app/components/crm/CrmSelectTenant.tsx");
  const access = read("app/components/crm/CrmPageAccessNotice.tsx");
  const ui = read("app/components/crm/CrmUiError.tsx");
  const mw = read("middleware.ts");
  const exemptions = read("app/lib/auth/masterNoTenantApi.ts");
  assert.match(notice, /heading="Select a tenant"/);
  assert.match(notice, /SELECT_TENANT_PATH/);
  assert.match(notice, /Open the tenant picker/);
  assert.match(access, /crmPageSelectTenantDenied/);
  assert.match(access, /CrmSelectTenant/);
  assert.match(ui, /text === (?:CRM_SELECT_TENANT|"Select a tenant")/);
  assert.match(ui, /CrmSelectTenant/);
  assert.match(mw, /productId === "crm" && !path\.startsWith\("\/api\/"\)/);
  assert.doesNotMatch(mw, /productId === "crm" \|\| productId === "collections"/);
  assert.doesNotMatch(exemptions, /\/api\/crm/);
});

test("join tenantIn locks UUID tenant_id and fail-closes empty cols", function () {
  assert.equal(
    joinTenantEq("c", "tenant_id", "o", "tenant_id"),
    'TRIM(c."tenant_id"::text) = TRIM(o."tenant_id"::text)'
  );
  assert.throws(
    function () {
      joinTenantEq("c", "", "o", "tenant_id");
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
    }
  );
  assert.throws(
    function () {
      joinTenantEq("c", "tenant_id", "o", null);
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
    }
  );
  const nteParams: unknown[] = [];
  assert.equal(
    nteJoinAny("c", "tenant_id", requireNteTenantMatchers(CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG), nteParams),
    'TRIM(c."tenant_id"::text) = ANY($1::text[])'
  );
  assert.deepEqual(nteParams, [[CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
  const src = read("app/lib/crm/opportunities.ts");
  assert.match(src, /function opportunityJoin[\s\S]*nteJoinAny\("c", cust\.tenantId, matchers, params\)/);
  assert.match(src, /function quoteJoin[\s\S]*joinTenantEq\("o", opp\.tenantId, "q", cols\.tenantId\)/);
  assert.match(src, /function quoteJoin[\s\S]*nteJoinAny\("c", cust\.tenantId, matchers, params\)/);
  const wrap = read("app/lib/crm/contactsSource.ts");
  assert.match(wrap, /c ON " \+\s*nteJoinAny\("c", join\.tenantId, matchers, tenant\.params\)/);
  assert.doesNotMatch(src, /CRM_YB_COMPANY_TAG|company_tag/);
});
