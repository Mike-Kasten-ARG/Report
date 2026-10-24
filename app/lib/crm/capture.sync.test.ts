import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crmScopeSeesAll } from "../auth/crmRoles";
import { TenantAuthError } from "../auth/tenantAuthError";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_STATUS } from "../tenantScopeConstants";
import { nteTenantMatchers } from "./accountsModel";
import { CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "./accountsRoutes";

const here = dirname(fileURLToPath(import.meta.url));
const TENANT_A = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const TENANT_B = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const USER_A = "11111111-2222-4333-8444-555555555555";
const BF_ID = "22222222-2222-2222-2222-222222222222";

type SqlCall = { text: string; params: unknown[] };
type LiveTenant = { id: string; name: string; slug: string; company_tag: string; active: boolean };

const sqlCalls: SqlCall[] = [];
let getCrmSqlCount = 0;
let listAccountsCount = 0;
let listOppsCount = 0;
let lookupTenantCount = 0;
let lookupUserCount = 0;
let resolveBookCount = 0;
let liveTenants: Record<string, LiveTenant | null> = {};
let liveUsers: Record<string, { id: string; active: boolean } | null> = {};
let bookByKey: Record<string, { role: "salesperson" | "manager" | "master"; salesmanKeys: string[] | null; customerNums: string[] | null }> =
  {};
let accountHints: { nteCustomerId: string; email: string; informCustomerId: string; accountNumber: string; name: string }[] = [];
let insertCount = 0;

function read(rel: string) {
  return readFileSync(join(here, rel), "utf8");
}

function bookKey(userId: string, tenantId: string) {
  return userId + "::" + tenantId;
}

function activitySchemaRows(): Record<string, unknown>[] {
  return [
    { column_name: "id" },
    { column_name: "tenant_id" },
    { column_name: "account_cust_num" },
    { column_name: "type" },
    { column_name: "subject" },
    { column_name: "body" },
    { column_name: "source" },
    { column_name: "external_id" },
    { column_name: "provider" },
    { column_name: "created_at" },
  ];
}

function contactSchemaRows(): Record<string, unknown>[] {
  return [
    { table_name: "nte_contacts", column_name: "id" },
    { table_name: "nte_contacts", column_name: "email" },
    { table_name: "nte_contacts", column_name: "nte_customer_id" },
    { table_name: "nte_contacts", column_name: "tenant_id" },
    { table_name: "nte_customer", column_name: "id" },
    { table_name: "nte_customer", column_name: "cust_num" },
    { table_name: "nte_customer", column_name: "account_number" },
    { table_name: "nte_customer", column_name: "tenant_id" },
  ];
}

function createMockSql() {
  async function query(text: string, params: unknown[] = []) {
    sqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text) && /crm_activities/i.test(text)) return activitySchemaRows();
    if (/information_schema\.columns/i.test(text)) return contactSchemaRows();
    if (/INSERT INTO public\.crm_activities/i.test(text)) {
      insertCount += 1;
      return [{ id: "act-1" }];
    }
    return [];
  }
  const sql = function (text: string, params?: unknown[]) {
    return query(text, params || []);
  };
  (sql as { query: typeof query }).query = query;
  return sql;
}

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getCrmSql: function () {
      getCrmSqlCount += 1;
      return createMockSql();
    },
  },
});

mock.module(new URL("./accounts.ts", import.meta.url).href, {
  namedExports: {
    listCrmAccounts: async function (opts?: { scope?: { role?: string; salesmanKeys?: string[] | null; customerNums?: string[] | null } | null }) {
      listAccountsCount += 1;
      const scope = opts && opts.scope;
      if (!scope || crmScopeSeesAll(scope as import("../auth/crmRoles").CrmBookScope)) return accountHints;
      const nums = (scope.customerNums || []).map(function (num) {
        return String(num || "").trim().toLowerCase();
      });
      return accountHints.filter(function (account) {
        const inform = String(account.informCustomerId || "").trim().toLowerCase();
        const acct = String(account.accountNumber || "").trim().toLowerCase();
        return nums.indexOf(inform) >= 0 || nums.indexOf(acct) >= 0;
      });
    },
  },
});

mock.module(new URL("./opportunities.ts", import.meta.url).href, {
  namedExports: {
    listCrmOpportunities: async function () {
      listOppsCount += 1;
      return { opportunities: [] };
    },
  },
});

mock.module(new URL("../auth/activeSessionTenant.ts", import.meta.url).href, {
  namedExports: {
    lookupActiveSessionTenant: async function (tenantId: string) {
      lookupTenantCount += 1;
      const id = String(tenantId || "").trim();
      if (Object.prototype.hasOwnProperty.call(liveTenants, id)) return liveTenants[id];
      return null;
    },
  },
});

mock.module(new URL("../auth/crmRolesStore.ts", import.meta.url).href, {
  namedExports: {
    resolveStoredCrmBookScope: async function (opts: { userId: string; tenantId: string }) {
      resolveBookCount += 1;
      const hit = bookByKey[bookKey(opts.userId, opts.tenantId)];
      if (hit) return hit;
      return { role: "salesperson", salesmanKeys: [], customerNums: [] };
    },
  },
});

mock.module(new URL("../auth/liveSessionUser.ts", import.meta.url).href, {
  namedExports: {
    lookupLiveSessionUser: async function (userId: string) {
      lookupUserCount += 1;
      const id = String(userId || "").trim();
      if (Object.prototype.hasOwnProperty.call(liveUsers, id)) return liveUsers[id];
      return { id: id, active: true };
    },
  },
});

function resetSync() {
  sqlCalls.length = 0;
  getCrmSqlCount = 0;
  listAccountsCount = 0;
  listOppsCount = 0;
  lookupTenantCount = 0;
  lookupUserCount = 0;
  resolveBookCount = 0;
  insertCount = 0;
  liveTenants = {};
  liveUsers = {};
  bookByKey = {};
  accountHints = [];
}

async function loadCapture() {
  return import("./capture");
}

function captureItem(opts?: { externalId?: string; emails?: string[] }) {
  return {
    source: "email" as const,
    provider: "microsoft" as const,
    externalId: opts && opts.externalId ? opts.externalId : "mail-1",
    threadId: "t1",
    subject: "Quote",
    body: "Pricing?",
    occurredAt: "2026-09-20T14:00:00.000Z",
    emails: opts && opts.emails ? opts.emails : ["buyer@acme.test"],
    createdBy: "rep@yb.test",
  };
}

test("cron capture-sync resolves per-mailbox book and never ingests unscoped", function () {
  const cron = read("../../api/cron/crm-capture-sync/route.ts");
  assert.match(cron, /resolveCaptureSyncScope/);
  assert.match(cron, /tenantId: connection\.tenantId/);
  assert.match(cron, /userId: connection\.userId/);
  assert.match(cron, /try \{\s*const resolved = await resolveCaptureSyncScope/s);
  assert.match(cron, /if \(!resolved\.ok\)/);
  assert.match(cron, /denied \+= 1/);
  assert.match(cron, /denies\.push/);
  assert.match(cron, /reason: resolved\.reason/);
  assert.match(cron, /\[crm-capture-sync\] skip mailbox reason=/);
  const capture = read("capture.ts");
  assert.match(capture, /"empty-tenant" \| "empty-book" \| "non-live"/);
  assert.match(capture, /reason: "non-live"/);
  assert.match(capture, /lookupLiveSessionUser/);
  assert.match(cron, /scope: resolved\.scope/);
  assert.match(cron, /companyTag: resolved\.companyTag/);
  assert.match(cron, /tenantId: resolved\.tenantId/);
  assert.match(cron, /denies: denies/);
  assert.doesNotMatch(
    cron,
    /ingestCapturedItems\(\{\s*tenantId: connection\.tenantId,\s*createdBy: connection\.mailboxEmail,\s*items: items,\s*\}\)/
  );
  assert.doesNotMatch(cron, /CRM_YB_/);
  assert.doesNotMatch(cron, /companyTag:\s*["']yb["']/);
  assert.doesNotMatch(cron, /companyTag:\s*["']bf["']/);
});

test("requireCaptureTenantMatchers is UUID-only and throws TenantAuthError", async function () {
  const { requireCaptureTenantMatchers } = await loadCapture();
  function deny(tenantId: string) {
    try {
      requireCaptureTenantMatchers(tenantId);
      assert.fail("expected TenantAuthError for " + tenantId);
    } catch (e) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, PICK_ONE_TENANT_STATUS);
      assert.equal((e as TenantAuthError).message, PICK_ONE_TENANT);
    }
  }
  deny("");
  deny("   ");
  deny("yb");
  deny("bf");
  deny(CRM_YB_COMPANY_TAG);
  deny("not-a-uuid");
  const matchers = requireCaptureTenantMatchers(TENANT_A, "acme");
  assert.deepEqual(matchers, nteTenantMatchers(TENANT_A, "acme"));
  assert.equal(matchers.indexOf("yb") < 0, true);
  assert.equal(matchers.indexOf("bf") < 0, true);
});

test("resolveCaptureSyncScope denies empty tenant and YB/BF tags without SQL", async function () {
  const { resolveCaptureSyncScope } = await loadCapture();
  resetSync();
  const empty = await resolveCaptureSyncScope({ tenantId: "", userId: USER_A });
  assert.deepEqual(empty, { ok: false, reason: "empty-tenant" });
  assert.equal(lookupTenantCount, 0);
  assert.equal(resolveBookCount, 0);
  assert.equal(getCrmSqlCount, 0);

  resetSync();
  const ybTag = await resolveCaptureSyncScope({ tenantId: "yb", userId: USER_A });
  assert.deepEqual(ybTag, { ok: false, reason: "empty-tenant" });
  assert.equal(lookupTenantCount, 0);
  assert.equal(resolveBookCount, 0);

  resetSync();
  const bfTag = await resolveCaptureSyncScope({ tenantId: "bf", userId: USER_A });
  assert.deepEqual(bfTag, { ok: false, reason: "empty-tenant" });
  assert.equal(lookupTenantCount, 0);
  assert.equal(resolveBookCount, 0);

  resetSync();
  const missingUser = await resolveCaptureSyncScope({ tenantId: TENANT_A, userId: "" });
  assert.deepEqual(missingUser, { ok: false, reason: "empty-tenant" });
  assert.equal(lookupTenantCount, 0);
});

test("empty capture book does no SQL", async function () {
  const { ingestCapturedItems, resolveCaptureSyncScope, loadCaptureDirectory } = await loadCapture();
  const item = captureItem();

  resetSync();
  const missingScope = await ingestCapturedItems({
    tenantId: TENANT_A,
    companyTag: "acme",
    items: [item],
  });
  assert.deepEqual(missingScope, { inserted: 0, linked: 0, skipped: 1 });
  assert.equal(getCrmSqlCount, 0);
  assert.equal(listAccountsCount, 0);
  assert.equal(listOppsCount, 0);
  assert.deepEqual(sqlCalls, []);

  resetSync();
  const emptyBook = await ingestCapturedItems({
    tenantId: TENANT_A,
    companyTag: "acme",
    items: [item],
    scope: { role: "salesperson", salesmanKeys: ["H"], customerNums: [] },
  });
  assert.deepEqual(emptyBook, { inserted: 0, linked: 0, skipped: 1 });
  assert.equal(getCrmSqlCount, 0);
  assert.equal(listAccountsCount, 0);
  assert.equal(listOppsCount, 0);
  assert.deepEqual(sqlCalls, []);

  resetSync();
  liveTenants[TENANT_A] = { id: TENANT_A, name: "Acme", slug: "acme", company_tag: "acme", active: true };
  bookByKey[bookKey(USER_A, TENANT_A)] = { role: "salesperson", salesmanKeys: ["H"], customerNums: [] };
  const resolved = await resolveCaptureSyncScope({ tenantId: TENANT_A, userId: USER_A });
  assert.deepEqual(resolved, { ok: false, reason: "empty-book" });
  assert.equal(getCrmSqlCount, 0);
  assert.equal(listAccountsCount, 0);
  assert.deepEqual(sqlCalls, []);

  resetSync();
  const directory = await loadCaptureDirectory({
    tenantId: TENANT_A,
    companyTag: "acme",
    scope: { role: "salesperson", salesmanKeys: ["H"], customerNums: [] },
  });
  assert.deepEqual(directory, { contacts: [], accounts: [], opportunities: [] });
  assert.equal(listAccountsCount, 0);
  assert.equal(listOppsCount, 0);
  assert.equal(getCrmSqlCount, 0);
});

test("out-of-book capture record is skipped and not inserted", async function () {
  const { ingestCapturedItems } = await loadCapture();
  const outItem = captureItem({ externalId: "out-1", emails: ["out@acme.test"] });
  const accounts = [
    {
      nteCustomerId: "acct-in",
      email: "ap@acme.test",
      informCustomerId: "1001",
      accountNumber: "1001",
      name: "In book",
    },
    {
      nteCustomerId: "acct-out",
      email: "out@acme.test",
      informCustomerId: "2002",
      accountNumber: "2002",
      name: "Out of book",
    },
  ];
  const book = { role: "salesperson" as const, salesmanKeys: ["H"], customerNums: ["1001"] };
  const seeAll = { role: "master" as const, salesmanKeys: null, customerNums: null };

  resetSync();
  accountHints = accounts;
  const unscoped = await ingestCapturedItems({
    tenantId: TENANT_A,
    companyTag: "acme",
    items: [outItem],
    scope: seeAll,
  });
  assert.equal(unscoped.inserted, 1, "out@acme.test must match the mocked out-of-book account when unscoped");
  assert.equal(insertCount, 1);

  resetSync();
  accountHints = accounts;
  const result = await ingestCapturedItems({
    tenantId: TENANT_A,
    companyTag: "acme",
    items: [outItem],
    scope: book,
  });
  assert.equal(result.inserted, 0);
  assert.equal(result.linked, 0);
  assert.equal(result.skipped, 1);
  assert.equal(insertCount, 0);
  assert.equal(
    sqlCalls.some(function (call) {
      return /INSERT INTO public\.crm_activities/i.test(call.text);
    }),
    false
  );
});

test("capture sync isolates tenants and never falls back to YB or BF", async function () {
  const { ingestCapturedItems, resolveCaptureSyncScope, requireCaptureTenantMatchers } = await loadCapture();

  resetSync();
  liveTenants[TENANT_A] = { id: TENANT_A, name: "Acme", slug: "acme", company_tag: "acme", active: true };
  liveTenants[TENANT_B] = { id: TENANT_B, name: "Beta", slug: "beta", company_tag: "beta", active: true };
  bookByKey[bookKey(USER_A, TENANT_A)] = { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001"] };
  bookByKey[bookKey(USER_A, TENANT_B)] = { role: "salesperson", salesmanKeys: ["CT"], customerNums: ["2002"] };

  const scopeA = await resolveCaptureSyncScope({ tenantId: TENANT_A, userId: USER_A });
  assert.equal(scopeA.ok, true);
  if (scopeA.ok) {
    assert.equal(scopeA.tenantId, TENANT_A);
    assert.equal(scopeA.companyTag, "acme");
    assert.deepEqual(scopeA.scope.customerNums, ["1001"]);
    assert.notEqual(scopeA.companyTag, CRM_YB_COMPANY_TAG);
    assert.notEqual(scopeA.tenantId, CRM_YB_TENANT_ID);
    assert.notEqual(scopeA.tenantId, BF_ID);
    assert.deepEqual(scopeA.matchers, nteTenantMatchers(TENANT_A, "acme"));
  }

  const scopeB = await resolveCaptureSyncScope({ tenantId: TENANT_B, userId: USER_A });
  assert.equal(scopeB.ok, true);
  if (scopeB.ok && scopeA.ok) {
    assert.equal(scopeB.tenantId, TENANT_B);
    assert.equal(scopeB.companyTag, "beta");
    assert.deepEqual(scopeB.scope.customerNums, ["2002"]);
    assert.notDeepEqual(scopeA.matchers, scopeB.matchers);
    assert.equal(scopeA.matchers.indexOf(TENANT_B) < 0, true);
    assert.equal(scopeB.matchers.indexOf(TENANT_A) < 0, true);
  }

  resetSync();
  liveTenants[TENANT_A] = { id: TENANT_A, name: "Acme", slug: "acme", company_tag: "acme", active: true };
  const otherTenantMissing = await resolveCaptureSyncScope({ tenantId: TENANT_B, userId: USER_A });
  assert.deepEqual(otherTenantMissing, { ok: false, reason: "non-live" });
  assert.equal(resolveBookCount, 0);
  assert.equal(lookupUserCount, 0);

  resetSync();
  liveTenants[TENANT_A] = { id: TENANT_A, name: "Acme", slug: "acme", company_tag: "acme", active: true };
  liveUsers[USER_A] = { id: USER_A, active: false };
  bookByKey[bookKey(USER_A, TENANT_A)] = { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001"] };
  const inactiveOwner = await resolveCaptureSyncScope({ tenantId: TENANT_A, userId: USER_A });
  assert.deepEqual(inactiveOwner, { ok: false, reason: "non-live" });
  assert.equal(lookupUserCount, 1);
  assert.equal(resolveBookCount, 0);

  resetSync();
  await assert.rejects(
    function () {
      return ingestCapturedItems({
        tenantId: "yb",
        items: [captureItem()],
        scope: { role: "master", salesmanKeys: null, customerNums: null },
      });
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.status === PICK_ONE_TENANT_STATUS && e.message === PICK_ONE_TENANT;
    }
  );
  assert.equal(getCrmSqlCount, 0);
  assert.deepEqual(sqlCalls, []);

  resetSync();
  const bfEmpty = await ingestCapturedItems({
    tenantId: BF_ID,
    companyTag: "bf",
    items: [captureItem()],
  });
  assert.deepEqual(bfEmpty, { inserted: 0, linked: 0, skipped: 1 });
  assert.equal(getCrmSqlCount, 0);
  assert.deepEqual(sqlCalls, []);

  const ybLive = requireCaptureTenantMatchers(CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG);
  assert.deepEqual(ybLive, nteTenantMatchers(CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG));
});
