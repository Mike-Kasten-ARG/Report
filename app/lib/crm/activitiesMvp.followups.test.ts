import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import type { CrmBookScope } from "../auth/crmRoles";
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
  phone: "",
  email: "",
  creditHold: false,
  informCustomerId: CUST_NUM,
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
};

type LookupOpts = {
  tenantId: string;
  accountKey?: string;
  nteCustomerId?: string;
  scope?: CrmBookScope | null;
};
const lookupCalls: LookupOpts[] = [];

function accountFor(opts: LookupOpts): CrmAccount | null {
  const key = String(opts.accountKey || opts.nteCustomerId || "").trim();
  if (opts.tenantId !== TENANT_A) return null;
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
  gate.tenantId = TENANT_A;
  gate.scope = BOOK_SCOPE;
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
  sqlCalls.length = 0;
  const byCust = await postFollowUp(CUST_NUM, { type: "note", body: "via cust route", followUpAt: "2026-11-19" });
  assert.equal(byCust.status, 201);
  assert.equal(boundOf(lastInsert()).account_cust_num, CUST_NUM);
});
