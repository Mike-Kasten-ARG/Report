import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, mock, test } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextResponse } from "next/server";
import { crmScopeAllowsCustomer, type CrmBookScope } from "../auth/crmRoles";
import type { CrmAccount } from "./accountsModel";

const TENANT_A = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const TENANT_B = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const ACCOUNT_UUID = "15f130a1-65a2-45c3-8368-7c6f2acca868";
const OTHER_ACCOUNT_UUID = "cccccccc-dddd-4eee-8fff-000000000001";
const CUST_NUM = "1001";
const OTHER_CUST_NUM = "1002";
const MISSING_CUST_NUM = "9999";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BOOK_SCOPE: CrmBookScope = {
  role: "salesperson",
  salesmanKeys: ["H"],
  customerNums: [CUST_NUM],
};
const OTHER_SALESPERSON: CrmBookScope = {
  role: "salesperson",
  salesmanKeys: ["CT"],
  customerNums: [OTHER_CUST_NUM],
};

const ACCOUNT: CrmAccount = {
  nteCustomerId: ACCOUNT_UUID,
  name: "Acme",
  accountNumber: CUST_NUM,
  status: "Active",
  phone: "212-555-0100",
  email: "",
  creditHold: false,
  informCustomerId: CUST_NUM,
  tenantId: TENANT_A,
};

const OTHER_ACCOUNT: CrmAccount = {
  nteCustomerId: OTHER_ACCOUNT_UUID,
  name: "Beta",
  accountNumber: OTHER_CUST_NUM,
  status: "Active",
  phone: "",
  email: "",
  creditHold: false,
  informCustomerId: OTHER_CUST_NUM,
  tenantId: TENANT_A,
};

type LookupOpts = {
  tenantId: string;
  accountKey?: string;
  nteCustomerId?: string;
  scope?: CrmBookScope | null;
};
const lookupCalls: LookupOpts[] = [];
let lookupIgnoreSessionTenant = false;
let lookupThrow = false;

function accountFor(opts: LookupOpts): CrmAccount | null {
  const key = String(opts.accountKey || opts.nteCustomerId || "").trim();
  if (!lookupIgnoreSessionTenant && opts.tenantId !== TENANT_A) return null;
  const scope = opts.scope;
  if (!scope) return null;
  const inBook = function (account: CrmAccount) {
    const nums = scope.customerNums || [];
    return nums.indexOf(account.informCustomerId) >= 0 || nums.indexOf(account.accountNumber) >= 0;
  };
  if (key === CUST_NUM || key === ACCOUNT_UUID) return inBook(ACCOUNT) ? ACCOUNT : null;
  if (key === OTHER_CUST_NUM || key === OTHER_ACCOUNT_UUID) return inBook(OTHER_ACCOUNT) ? OTHER_ACCOUNT : null;
  return null;
}

type SqlCall = { text: string; params: unknown[] };
const sqlCalls: SqlCall[] = [];
type StoredRow = Record<string, unknown>;
const activityStore: StoredRow[] = [];

function activityColumns(): Record<string, unknown>[] {
  return [
    "id",
    "tenant_id",
    "account_cust_num",
    "customer_id",
    "opportunity_id",
    "type",
    "subject",
    "body",
    "follow_up_at",
    "created_by",
    "created_at",
  ].map(function (name) {
    return { column_name: name };
  });
}

function boundInsert(text: string, params: unknown[]): StoredRow {
  const match = text.match(/INSERT INTO public\.crm_activities \(([^)]+)\)/i);
  assert.ok(match, "expected crm_activities INSERT");
  const names = match[1].split(",").map(function (name) {
    return name.trim();
  });
  const bound: StoredRow = {};
  for (let i = 0; i < names.length; i++) bound[names[i]] = params[i];
  const uuidCols = ["customer_id", "id"];
  for (let i = 0; i < uuidCols.length; i++) {
    const value = bound[uuidCols[i]];
    if (value != null && value !== "" && !UUID_RE.test(String(value))) {
      throw new Error('invalid input syntax for type uuid: "' + String(value) + '"');
    }
  }
  return bound;
}

function returningRow(bound: StoredRow): StoredRow {
  return {
    id: bound.id,
    tenant_id: bound.tenant_id,
    type: bound.type,
    body: bound.body,
    subject: bound.subject,
    account_cust_num: bound.account_cust_num,
    customer_id: bound.customer_id,
    opportunity_id: bound.opportunity_id,
    follow_up_at: bound.follow_up_at,
    created_by: bound.created_by,
    created_at: bound.created_at || "2026-11-19T12:00:00.000Z",
  };
}

function eqParams(sql: string, column: string, params: unknown[]): string[] {
  const re = new RegExp("TRIM\\(" + column + "::text\\) = \\$(\\d+)", "gi");
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    out.push(String(params[Number(match[1]) - 1] || "").trim());
  }
  return out;
}

function tenantParams(sql: string, params: unknown[]): string[] {
  const re = /TRIM\(tenant_id::text\) IN \(([^)]+)\)/i;
  const match = sql.match(re);
  if (!match) return [];
  const placeholders = match[1].match(/\$(\d+)/g) || [];
  const out: string[] = [];
  for (let i = 0; i < placeholders.length; i++) {
    out.push(String(params[Number(placeholders[i].slice(1)) - 1] || "").trim());
  }
  return out;
}

function selectActivities(sql: string, params: unknown[]): StoredRow[] {
  const tenants = tenantParams(sql, params);
  const accountKeys = eqParams(sql, "account_cust_num", params).concat(eqParams(sql, "customer_id", params));
  const dueOnly = /follow_up_at IS NOT NULL/i.test(sql);
  const out: StoredRow[] = [];
  for (let i = 0; i < activityStore.length; i++) {
    const row = activityStore[i];
    if (tenants.length && tenants.indexOf(String(row.tenant_id || "")) < 0) continue;
    if (accountKeys.length) {
      const keys = [String(row.account_cust_num || ""), String(row.customer_id || "")];
      let hit = false;
      for (let k = 0; k < accountKeys.length; k++) {
        if (keys.indexOf(accountKeys[k]) >= 0) hit = true;
      }
      if (!hit) continue;
    }
    if (dueOnly && !row.follow_up_at) continue;
    out.push(returningRow(row));
  }
  return out;
}

function createMockSql() {
  async function query(text: string, params: unknown[] = []) {
    sqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) {
      if (/table_name = 'crm_opportunities'/i.test(text)) return [];
      return activityColumns();
    }
    if (/INSERT INTO public\.crm_activities/i.test(text)) {
      const bound = boundInsert(text, params);
      activityStore.push(bound);
      return [returningRow(bound)];
    }
    if (/FROM public\.crm_activities/i.test(text)) return selectActivities(text, params);
    return [];
  }
  const sql = function (text: string, params?: unknown[]) {
    return query(text, params || []);
  };
  (sql as { query: typeof query }).query = query;
  return sql;
}

const gate = {
  tenantId: TENANT_A,
  companyTag: "yb",
  username: "mike",
  userId: "u1",
  scope: BOOK_SCOPE as CrmBookScope,
};

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getCrmSql: function () {
      return createMockSql();
    },
  },
});

mock.module(new URL("./accounts.ts", import.meta.url).href, {
  namedExports: {
    getCrmAccount: async function (opts: LookupOpts) {
      lookupCalls.push(opts);
      const key = String(opts.nteCustomerId || "").trim();
      if (!UUID_RE.test(key)) return null;
      return accountFor({ ...opts, accountKey: key });
    },
    getCrmAccountByIdOrCustNum: async function (opts: LookupOpts) {
      lookupCalls.push(opts);
      if (lookupThrow) throw new Error("account lookup failed");
      return accountFor(opts);
    },
  },
});

mock.module(new URL("./contacts.ts", import.meta.url).href, {
  namedExports: {
    loadCrmContact: async function () {
      return null;
    },
    loadCrmContacts: async function () {
      return { contacts: [] };
    },
  },
});

mock.module(new URL("./opportunities.ts", import.meta.url).href, {
  namedExports: {
    getCrmOpportunity: async function () {
      return null;
    },
    listCrmOpportunityStages: async function () {
      return {};
    },
    listCrmOpportunityTodayLabels: async function () {
      return {};
    },
  },
});

mock.module(new URL("./activityAuth.ts", import.meta.url).href, {
  namedExports: {
    requireCrmActivityApi: async function () {
      return {
        ok: true,
        tenantId: gate.tenantId,
        companyTag: gate.companyTag,
        username: gate.username,
        userId: gate.userId,
        isMaster: false,
        scope: gate.scope,
      };
    },
  },
});

mock.module(new URL("../demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
  },
});

let mvp: typeof import("./activitiesMvp.ts");
let GET: (request: Request, context: { params: { id: string } }) => Promise<Response>;
let POST: (request: Request, context: { params: { id: string } }) => Promise<Response>;

before(async function () {
  mvp = await import("./activitiesMvp.ts");
  const route = await import("../../api/crm/accounts/[id]/activities/route.ts");
  GET = route.GET;
  POST = route.POST;
});

function lastInsert(): SqlCall {
  for (let i = sqlCalls.length - 1; i >= 0; i--) {
    if (/INSERT INTO public\.crm_activities/i.test(sqlCalls[i].text)) return sqlCalls[i];
  }
  throw new Error("missing crm_activities INSERT");
}

function boundOf(call: SqlCall): StoredRow {
  return boundInsert(call.text, call.params);
}

function resetState() {
  mvp.resetCrmFollowUpColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  activityStore.length = 0;
  lookupIgnoreSessionTenant = false;
  lookupThrow = false;
  ACCOUNT.tenantId = TENANT_A;
  gate.tenantId = TENANT_A;
  gate.scope = BOOK_SCOPE;
}

function sqlBoundRawKey(key: string): boolean {
  for (let i = 0; i < sqlCalls.length; i++) {
    const params = sqlCalls[i].params;
    for (let p = 0; p < params.length; p++) {
      if (String(params[p] == null ? "" : params[p]).trim() === key) return true;
    }
  }
  return false;
}

function queriedActivities(): boolean {
  return sqlCalls.some(function (call) {
    return /FROM public\.crm_activities/i.test(call.text);
  });
}

function insertedActivities(): boolean {
  return sqlCalls.some(function (call) {
    return /INSERT INTO public\.crm_activities/i.test(call.text);
  });
}

function missingScope(): CrmBookScope {
  return null as unknown as CrmBookScope;
}

function todayCard(opts: {
  id: string;
  accountCustNum: string;
  body: string;
  accountId?: string;
  nteCustomerId?: string;
}) {
  const accountCustNum = opts.accountCustNum;
  const accountId = opts.accountId || accountCustNum;
  const nteCustomerId = opts.nteCustomerId || accountCustNum;
  return {
    id: opts.id,
    tenantId: TENANT_A,
    accountCustNum: accountCustNum,
    accountId: accountId,
    nteCustomerId: nteCustomerId,
    account_id: accountId,
    opportunityId: "",
    type: "call" as const,
    body: opts.body,
    followUpAt: "2026-11-19T12:00:00.000Z",
    follow_up_at: "2026-11-19T12:00:00.000Z",
    date: "2026-11-19",
    createdBy: "mike",
    createdAt: "2026-11-19T11:00:00.000Z",
    href: "/crm/today",
    kind: "call" as const,
    label: "Call",
    due: "today" as const,
  };
}

function seedLegacyUuidFollowUp(opts?: { tenantId?: string; accountKey?: string; createdBy?: string }) {
  activityStore.push({
    id: "legacy-uuid",
    tenant_id: opts && opts.tenantId ? opts.tenantId : TENANT_A,
    account_cust_num: opts && opts.accountKey ? opts.accountKey : ACCOUNT_UUID,
    customer_id: ACCOUNT_UUID,
    opportunity_id: null,
    type: "call",
    body: "legacy uuid follow-up",
    follow_up_at: "2026-11-19T12:00:00.000Z",
    created_by: opts && opts.createdBy ? opts.createdBy : "mike",
    created_at: "2026-11-19T11:00:00.000Z",
  });
}

async function getActivities(id: string) {
  return GET(new Request("http://local.test/api/crm/accounts/" + encodeURIComponent(id) + "/activities"), {
    params: { id: id },
  });
}

async function postFollowUp(id: string, body?: Record<string, unknown>) {
  return POST(
    new Request("http://local.test/api/crm/accounts/" + encodeURIComponent(id) + "/activities", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body || { type: "call", body: "ping", followUpAt: "2026-11-19" }),
    }),
    { params: { id: id } }
  );
}

test("salesperson GET activities by customer number returns 200 with the account's activities", async function () {
  resetState();
  seedLegacyUuidFollowUp();
  const res = await getActivities(CUST_NUM);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(Array.isArray(body.activities), true);
  assert.equal(body.activities.length >= 1, true);
  assert.equal(
    body.activities.some(function (row: { body?: string }) {
      return row.body === "legacy uuid follow-up";
    }),
    true
  );
  assert.ok(
    lookupCalls.some(function (call) {
      return String(call.accountKey || "") === CUST_NUM;
    })
  );
});

test("salesperson GET activities by uuid still returns 200", async function () {
  resetState();
  seedLegacyUuidFollowUp();
  const res = await getActivities(ACCOUNT_UUID);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.activities.length >= 1, true);
});

test("salesperson GET activities by customer number is 404 out of book, same body as missing", async function () {
  resetState();
  seedLegacyUuidFollowUp();
  const missing = await getActivities(MISSING_CUST_NUM);
  const other = await getActivities(OTHER_CUST_NUM);
  const missingBody = await missing.json();
  const otherBody = await other.json();
  assert.equal(missing.status, 404);
  assert.equal(other.status, 404);
  assert.deepEqual(otherBody, missingBody);
  assert.equal(otherBody.error, "Account not found");
});

test("salesperson GET activities by customer number is 404 cross-tenant, same body as missing", async function () {
  resetState();
  seedLegacyUuidFollowUp();
  const missing = await getActivities(MISSING_CUST_NUM);
  const missingBody = await missing.json();
  gate.tenantId = TENANT_B;
  const other = await getActivities(CUST_NUM);
  const otherBody = await other.json();
  assert.equal(missing.status, 404);
  assert.equal(other.status, 404);
  assert.deepEqual(otherBody, missingBody);
  assert.equal(otherBody.error, "Account not found");
});

test("salesperson follow-up created via uuid writes account_cust_num as customer number", async function () {
  resetState();
  const saved = await mvp.createCrmFollowUp({
    tenantId: TENANT_A,
    createdBy: "mike",
    accountCustNum: ACCOUNT_UUID,
    type: "call",
    body: "follow from uuid",
    followUpAt: "2026-11-19",
    scope: BOOK_SCOPE,
  });
  const bound = boundOf(lastInsert());
  assert.equal(bound.account_cust_num, CUST_NUM);
  assert.equal(bound.customer_id, ACCOUNT_UUID);
  assert.equal(bound.body, "follow from uuid");
  assert.equal(saved.accountCustNum, CUST_NUM);
});

test("salesperson follow-up created via customer number writes the same keys", async function () {
  resetState();
  await mvp.createCrmFollowUp({
    tenantId: TENANT_A,
    createdBy: "mike",
    accountCustNum: CUST_NUM,
    type: "note",
    body: "follow from cust num",
    followUpAt: "2026-11-19",
    scope: BOOK_SCOPE,
  });
  const bound = boundOf(lastInsert());
  assert.equal(bound.account_cust_num, CUST_NUM);
  assert.equal(bound.customer_id, ACCOUNT_UUID);
});

test("salesperson-created follow-up appears in Today and in account notes by uuid and customer number", async function () {
  resetState();
  await mvp.createCrmFollowUp({
    tenantId: TENANT_A,
    createdBy: "mike",
    accountCustNum: ACCOUNT_UUID,
    type: "call",
    body: "today ping",
    followUpAt: "2026-11-19",
    scope: BOOK_SCOPE,
  });
  const today = await mvp.listCrmTodayFollowUps({
    tenantId: TENANT_A,
    asOf: "2026-11-19",
    due: "all",
    limit: 50,
    scope: BOOK_SCOPE,
  });
  assert.equal(
    today.followUps.some(function (row) {
      return row.body === "today ping";
    }),
    true
  );
  const byUuid = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: ACCOUNT_UUID,
    limit: 50,
    scope: BOOK_SCOPE,
  });
  const byCust = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: CUST_NUM,
    limit: 50,
    scope: BOOK_SCOPE,
  });
  assert.equal(
    byUuid.some(function (row) {
      return row.body === "today ping";
    }),
    true
  );
  assert.equal(
    byCust.some(function (row) {
      return row.body === "today ping";
    }),
    true
  );
});

test("legacy uuid-keyed follow-up is found on Today and by customer number without rewriting the row", async function () {
  resetState();
  seedLegacyUuidFollowUp();
  const before = JSON.stringify(activityStore[0]);
  const today = await mvp.listCrmTodayFollowUps({
    tenantId: TENANT_A,
    asOf: "2026-11-19",
    due: "all",
    limit: 50,
    scope: BOOK_SCOPE,
  });
  assert.equal(
    today.followUps.some(function (row) {
      return row.body === "legacy uuid follow-up";
    }),
    true
  );
  const listed = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: CUST_NUM,
    limit: 50,
    scope: BOOK_SCOPE,
  });
  assert.equal(
    listed.some(function (row) {
      return row.body === "legacy uuid follow-up";
    }),
    true
  );
  assert.equal(JSON.stringify(activityStore[0]), before);
  assert.equal(activityStore[0].account_cust_num, ACCOUNT_UUID);
});

test("another salesperson does not see the follow-up on Today or by customer number", async function () {
  resetState();
  await mvp.createCrmFollowUp({
    tenantId: TENANT_A,
    createdBy: "mike",
    accountCustNum: CUST_NUM,
    type: "call",
    body: "mike only",
    followUpAt: "2026-11-19",
    scope: BOOK_SCOPE,
  });
  const today = await mvp.listCrmTodayFollowUps({
    tenantId: TENANT_A,
    asOf: "2026-11-19",
    due: "all",
    limit: 50,
    scope: OTHER_SALESPERSON,
  });
  assert.equal(
    today.followUps.some(function (row) {
      return row.body === "mike only";
    }),
    false
  );
  await assert.rejects(
    function () {
      return mvp.requireCrmFollowUpAccount({
        tenantId: TENANT_A,
        accountCustNum: CUST_NUM,
        scope: OTHER_SALESPERSON,
      });
    },
    /Account not found/
  );
});

test("another tenant does not see the follow-up on Today or account notes", async function () {
  resetState();
  await mvp.createCrmFollowUp({
    tenantId: TENANT_A,
    createdBy: "mike",
    accountCustNum: CUST_NUM,
    type: "call",
    body: "tenant a only",
    followUpAt: "2026-11-19",
    scope: BOOK_SCOPE,
  });
  const today = await mvp.listCrmTodayFollowUps({
    tenantId: TENANT_B,
    asOf: "2026-11-19",
    due: "all",
    limit: 50,
    scope: BOOK_SCOPE,
  });
  assert.equal(
    today.followUps.some(function (row) {
      return row.body === "tenant a only";
    }),
    false
  );
  const listed = await mvp.listCrmFollowUps({
    tenantId: TENANT_B,
    accountCustNum: CUST_NUM,
    limit: 50,
    scope: BOOK_SCOPE,
  });
  assert.equal(
    listed.some(function (row) {
      return row.body === "tenant a only";
    }),
    false
  );
});

test("POST /accounts/<uuid>/activities and /accounts/<custnum>/activities both persist account_cust_num", async function () {
  resetState();
  const byUuid = await postFollowUp(ACCOUNT_UUID, { type: "call", body: "via uuid route", followUpAt: "2026-11-19" });
  assert.equal(byUuid.status, 201);
  assert.equal(boundOf(lastInsert()).account_cust_num, CUST_NUM);
  assert.equal(boundOf(lastInsert()).tenant_id, ACCOUNT.tenantId);
  sqlCalls.length = 0;
  const byCust = await postFollowUp(CUST_NUM, { type: "note", body: "via cust route", followUpAt: "2026-11-19" });
  assert.equal(byCust.status, 201);
  assert.equal(boundOf(lastInsert()).account_cust_num, CUST_NUM);
  assert.equal(boundOf(lastInsert()).tenant_id, ACCOUNT.tenantId);
});

test("listCrmFollowUps does not bind an unresolved account key", async function () {
  resetState();
  const raw = "raw-unresolved-key";
  activityStore.push({
    id: "act-raw",
    tenant_id: TENANT_A,
    account_cust_num: raw,
    customer_id: null,
    opportunity_id: null,
    type: "call",
    body: "should not leak",
    follow_up_at: "2026-11-19T12:00:00.000Z",
    created_by: "mike",
    created_at: "2026-11-19T11:00:00.000Z",
  });
  const rows = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: raw,
    limit: 10,
    scope: BOOK_SCOPE,
  });
  assert.equal(rows.length, 0);
  assert.equal(sqlBoundRawKey(raw), false);
  assert.equal(queriedActivities(), false);
  assert.equal(lookupCalls.length >= 1, true);
});

test("listCrmFollowUps fails closed on empty and whitespace-only account keys", async function () {
  resetState();
  seedLegacyUuidFollowUp();
  const empty = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: "   ",
    limit: 10,
    scope: BOOK_SCOPE,
  });
  assert.equal(empty.length, 0);
  assert.equal(queriedActivities(), false);
  sqlCalls.length = 0;
  const listed = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNums: [""],
    limit: 10,
    scope: BOOK_SCOPE,
  });
  assert.equal(listed.length, 0);
  assert.equal(queriedActivities(), false);
});

test("listCrmFollowUps fails closed and does not bind raw input when account lookup throws", async function () {
  resetState();
  lookupThrow = true;
  const raw = "throw-unresolved-key";
  activityStore.push({
    id: "act-throw",
    tenant_id: TENANT_A,
    account_cust_num: raw,
    customer_id: null,
    opportunity_id: null,
    type: "call",
    body: "should not leak on throw",
    follow_up_at: "2026-11-19T12:00:00.000Z",
    created_by: "mike",
    created_at: "2026-11-19T11:00:00.000Z",
  });
  const rows = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: raw,
    limit: 10,
    scope: BOOK_SCOPE,
  });
  assert.equal(rows.length, 0);
  assert.equal(sqlBoundRawKey(raw), false);
  assert.equal(queriedActivities(), false);
  assert.equal(lookupCalls.length >= 1, true);
});

test("listCrmFollowUps fails closed and does not bind raw input when scope is missing", async function () {
  resetState();
  seedLegacyUuidFollowUp();
  activityStore.push({
    id: "custnum-row",
    tenant_id: TENANT_A,
    account_cust_num: CUST_NUM,
    customer_id: ACCOUNT_UUID,
    opportunity_id: null,
    type: "call",
    body: "should not leak without scope",
    follow_up_at: "2026-11-19T12:00:00.000Z",
    created_by: "mike",
    created_at: "2026-11-19T11:00:00.000Z",
  });
  const rows = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: CUST_NUM,
    limit: 10,
    scope: missingScope(),
  });
  assert.equal(rows.length, 0);
  assert.equal(sqlBoundRawKey(CUST_NUM), false);
  assert.equal(queriedActivities(), false);
  assert.equal(lookupCalls.length, 0);
});

test("Today book filter before the 24-account cap keeps in-book legacy uuid rows", async function () {
  resetState();
  for (let i = 0; i < 24; i++) {
    const cust = "90" + String(i + 1).padStart(2, "0");
    activityStore.push({
      id: "out-" + i,
      tenant_id: TENANT_A,
      account_cust_num: cust,
      customer_id: null,
      opportunity_id: null,
      type: "call",
      body: "out-of-book " + cust,
      follow_up_at: "2026-11-19T12:00:00.000Z",
      created_by: "mike",
      created_at: "2026-11-19T11:00:00.000Z",
    });
  }
  seedLegacyUuidFollowUp();
  const today = await mvp.listCrmTodayFollowUps({
    tenantId: TENANT_A,
    asOf: "2026-11-19",
    due: "all",
    limit: 50,
    scope: BOOK_SCOPE,
  });
  assert.equal(
    today.followUps.some(function (row) {
      return row.body === "legacy uuid follow-up";
    }),
    true
  );
  assert.equal(
    today.followUps.some(function (row) {
      return String(row.body || "").indexOf("out-of-book") >= 0;
    }),
    false
  );
  assert.equal(
    lookupCalls.filter(function (call) {
      const key = String(call.accountKey || "");
      return /^90\d{2}$/.test(key);
    }).length,
    0
  );
});

test("listCrmTodayFollowUps book-filters liveItems before stampTodaySalespersonLabels", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "activitiesMvp.ts"), "utf8");
  const today = src.slice(src.indexOf("export async function listCrmTodayFollowUps"));
  const stamp = today.indexOf("stampTodaySalespersonLabels");
  const prefilter = today.indexOf("applyLiveOpportunityStages(items, stages).filter");
  assert.equal(prefilter >= 0, true);
  assert.equal(stamp >= 0, true);
  assert.equal(prefilter < stamp, true);
  const window = today.slice(prefilter, stamp);
  assert.match(window, /todayFollowUpKnownOutOfBook\(opts\.scope, row\)/);
});

test("stampTodaySalespersonLabels 24-account cap skips out-of-book warehouse keys", async function () {
  resetState();
  const items = [];
  for (let i = 0; i < 24; i++) {
    const cust = "90" + String(i + 1).padStart(2, "0");
    items.push(todayCard({ id: "out-" + i, accountCustNum: cust, body: "out-of-book " + cust }));
  }
  items.push(todayCard({ id: "legacy-uuid", accountCustNum: ACCOUNT_UUID, body: "legacy uuid follow-up" }));
  const labeled = await mvp.stampTodaySalespersonLabels({
    tenantId: TENANT_A,
    items: items,
    scope: BOOK_SCOPE,
  });
  const legacy = labeled.find(function (row) {
    return row.body === "legacy uuid follow-up";
  });
  assert.ok(legacy);
  assert.equal(legacy && legacy.accountName, "Acme");
  assert.equal(
    lookupCalls.some(function (call) {
      return String(call.accountKey || "") === ACCOUNT_UUID;
    }),
    true
  );
  assert.equal(
    lookupCalls.filter(function (call) {
      const key = String(call.accountKey || "");
      return /^90\d{2}$/.test(key);
    }).length,
    0
  );
});

test("Today stamps name and phone on custnum-keyed follow-up rows", async function () {
  resetState();
  activityStore.push({
    id: "custnum-keyed",
    tenant_id: TENANT_A,
    account_cust_num: CUST_NUM,
    customer_id: ACCOUNT_UUID,
    opportunity_id: null,
    type: "call",
    body: "custnum keyed ping",
    follow_up_at: "2026-11-19T12:00:00.000Z",
    created_by: "mike",
    created_at: "2026-11-19T11:00:00.000Z",
  });
  const today = await mvp.listCrmTodayFollowUps({
    tenantId: TENANT_A,
    asOf: "2026-11-19",
    due: "all",
    limit: 50,
    scope: BOOK_SCOPE,
  });
  const row = today.followUps.find(function (item) {
    return item.body === "custnum keyed ping";
  });
  assert.ok(row);
  assert.equal(row && row.accountName, "Acme");
  assert.equal(String(row && row.phone ? row.phone : "").indexOf("555") >= 0, true);
  assert.ok(
    lookupCalls.some(function (call) {
      return String(call.accountKey || "") === CUST_NUM;
    })
  );
});

test("create follow-up writes tenant_id from the resolved account", async function () {
  resetState();
  await mvp.createCrmFollowUp({
    tenantId: TENANT_A,
    createdBy: "mike",
    accountCustNum: CUST_NUM,
    type: "call",
    body: "account tenant write",
    followUpAt: "2026-11-19",
    scope: BOOK_SCOPE,
  });
  const bound = boundOf(lastInsert());
  assert.equal(bound.tenant_id, ACCOUNT.tenantId);
  assert.equal(bound.tenant_id, TENANT_A);
});

test("create follow-up fails closed when the resolved account has no tenant_id", async function () {
  resetState();
  delete ACCOUNT.tenantId;
  await assert.rejects(
    function () {
      return mvp.createCrmFollowUp({
        tenantId: TENANT_A,
        createdBy: "mike",
        accountCustNum: CUST_NUM,
        type: "call",
        body: "missing account tenant",
        followUpAt: "2026-11-19",
        scope: BOOK_SCOPE,
      });
    },
    /Account not found/
  );
  assert.equal(insertedActivities(), false);
});

test("create follow-up is rejected when session tenant differs from account tenant", async function () {
  resetState();
  lookupIgnoreSessionTenant = true;
  ACCOUNT.tenantId = TENANT_A;
  await assert.rejects(
    function () {
      return mvp.createCrmFollowUp({
        tenantId: TENANT_B,
        createdBy: "mike",
        accountCustNum: CUST_NUM,
        type: "call",
        body: "cross tenant",
        followUpAt: "2026-11-19",
        scope: BOOK_SCOPE,
      });
    },
    /Account not found/
  );
  assert.equal(insertedActivities(), false);
});

test("Today filter after stamp also allows accountId or nteCustomerId", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "activitiesMvp.ts"), "utf8");
  const today = src.slice(src.indexOf("export async function listCrmTodayFollowUps"));
  assert.match(today, /todayFollowUpKnownOutOfBook/);
  assert.match(today, /crmScopeAllowsCustomer\(opts\.scope, row\.accountCustNum\)/);
  assert.match(today, /crmScopeAllowsCustomer\(opts\.scope, row\.accountId\)/);
  assert.match(today, /crmScopeAllowsCustomer\(opts\.scope, row\.nteCustomerId\)/);
  assert.match(src, /followUpWriteTenantId/);
  assert.match(src, /values: unknown\[\] = \[id, writeTenant, type, body\]/);
  assert.doesNotMatch(src, /values: unknown\[\] = \[id, input\.tenantId, type, body\]/);
});

test("listCrmTodayFollowUps prefilter excludes known out-of-book rows whose accountId or nteCustomerId the scope would allow", async function () {
  resetState();
  const mixedScope: CrmBookScope = {
    role: "salesperson",
    salesmanKeys: ["H"],
    customerNums: [CUST_NUM, ACCOUNT_UUID],
  };
  const mixed = todayCard({
    id: "mixed-oob",
    accountCustNum: "9001",
    accountId: ACCOUNT_UUID,
    nteCustomerId: ACCOUNT_UUID,
    body: "oob warehouse with in-book uuid",
  });
  assert.equal(mvp.todayFollowUpKnownOutOfBook(mixedScope, mixed), true);
  assert.equal(crmScopeAllowsCustomer(mixedScope, mixed.accountCustNum), false);
  assert.equal(crmScopeAllowsCustomer(mixedScope, mixed.accountId), true);
  assert.equal(crmScopeAllowsCustomer(mixedScope, mixed.nteCustomerId), true);

  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "activitiesMvp.ts"), "utf8");
  const todayFn = src.slice(src.indexOf("export async function listCrmTodayFollowUps"));
  const prefilter = todayFn.indexOf("applyLiveOpportunityStages(items, stages).filter");
  const stamp = todayFn.indexOf("stampTodaySalespersonLabels");
  const post = todayFn.indexOf("labeled = labeled.filter");
  assert.equal(prefilter >= 0 && prefilter < stamp && stamp < post, true);
  assert.match(todayFn.slice(prefilter, stamp), /todayFollowUpKnownOutOfBook\(opts\.scope, row\)/);
  assert.match(todayFn.slice(post), /crmScopeAllowsCustomer\(opts\.scope, row\.accountId\)/);
  assert.match(todayFn.slice(post), /crmScopeAllowsCustomer\(opts\.scope, row\.nteCustomerId\)/);

  const labeled = await mvp.stampTodaySalespersonLabels({
    tenantId: TENANT_A,
    items: [mixed],
    scope: mixedScope,
  });
  const postStampWouldKeep = labeled.filter(function (row) {
    if (crmScopeAllowsCustomer(mixedScope, row.accountCustNum)) return true;
    return crmScopeAllowsCustomer(mixedScope, row.accountId) || crmScopeAllowsCustomer(mixedScope, row.nteCustomerId);
  });
  assert.equal(postStampWouldKeep.length, 1);

  activityStore.push({
    id: "mixed-oob",
    tenant_id: TENANT_A,
    account_cust_num: "9001",
    customer_id: ACCOUNT_UUID,
    opportunity_id: null,
    type: "call",
    body: "oob warehouse with in-book uuid",
    follow_up_at: "2026-11-19T12:00:00.000Z",
    created_by: "mike",
    created_at: "2026-11-19T11:00:00.000Z",
  });
  const today = await mvp.listCrmTodayFollowUps({
    tenantId: TENANT_A,
    asOf: "2026-11-19",
    due: "all",
    limit: 50,
    scope: mixedScope,
  });
  assert.equal(
    today.followUps.some(function (row) {
      return row.body === "oob warehouse with in-book uuid";
    }),
    false
  );
});
