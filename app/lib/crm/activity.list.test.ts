import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { NextResponse } from "next/server";
import type { CrmBookScope } from "../auth/crmRoles";
import { isClientError } from "../http/clientError";
import type { CrmAccount } from "./accountsModel";

const TENANT_A = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const TENANT_B = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const ACCOUNT_UUID = "15f130a1-65a2-45c3-8368-7c6f2acca868";
const OTHER_ACCOUNT_UUID = "cccccccc-dddd-4eee-8fff-000000000001";
const CUST_NUM = "1001";
const OTHER_CUST_NUM = "1002";
const MISSING_CUST_NUM = "9999";
const MISSING_UUID = "dddddddd-eeee-4fff-8000-111111111111";
const NOTE_BODY = "alpha account note";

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
const MASTER_SCOPE: CrmBookScope = {
  role: "master",
  salesmanKeys: null,
  customerNums: null,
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
  companyTag?: string | null;
  accountKey: string;
  scope?: CrmBookScope | null;
};
const lookupCalls: LookupOpts[] = [];

function accountFor(opts: LookupOpts): CrmAccount | null {
  const key = String(opts.accountKey || "").trim();
  if (opts.tenantId !== TENANT_A) return null;
  const scope = opts.scope;
  if (!scope) return null;
  const nums = scope.customerNums;
  const inBook = function (account: CrmAccount) {
    if (nums == null) return true;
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
    "customer_id",
    "account_cust_num",
    "contact_id",
    "opportunity_id",
    "type",
    "subject",
    "body",
    "created_by",
    "created_at",
    "updated_at",
  ].map(function (name) {
    return { column_name: name };
  });
}

function tenantParams(sql: string, params: unknown[]): string[] {
  const match = sql.match(/TRIM\(tenant_id::text\) IN \(([^)]+)\)/i);
  if (!match) return [];
  const placeholders = match[1].match(/\$(\d+)/g) || [];
  const out: string[] = [];
  for (let i = 0; i < placeholders.length; i++) {
    out.push(String(params[Number(placeholders[i].slice(1)) - 1] || "").trim());
  }
  return out;
}

function eqParams(sql: string, column: string, params: unknown[]): string[] {
  const re = new RegExp(column + "::text = \\$(\\d+)", "gi");
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    out.push(String(params[Number(match[1]) - 1] || "").trim());
  }
  return out;
}

function selectActivities(sql: string, params: unknown[]): StoredRow[] {
  const tenants = tenantParams(sql, params);
  const accountKeys = eqParams(sql, "account_cust_num", params).concat(eqParams(sql, "customer_id", params));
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
    out.push(row);
  }
  return out;
}

function createMockSql() {
  async function query(text: string, params: unknown[] = []) {
    sqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) return activityColumns();
    if (/FROM public\.crm_activities/i.test(text)) {
      const rows = selectActivities(text, params);
      if (/MAX\(/i.test(text)) {
        return [{ last_touch_at: rows[0] ? rows[0].created_at : null }];
      }
      return rows;
    }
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
  isMaster: false,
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
    getCrmAccountByIdOrCustNum: function (opts: LookupOpts) {
      lookupCalls.push(opts);
      return accountFor(opts);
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
        isMaster: gate.isMaster,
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

let activity: typeof import("./activity.ts");
let GET: (request: Request) => Promise<Response>;

before(async function () {
  activity = await import("./activity.ts");
  const route = await import("../../api/crm/activity/route.ts");
  GET = route.GET;
});

function seedAlphaNote() {
  activityStore.push({
    id: "note-alpha",
    tenant_id: TENANT_A,
    account_cust_num: CUST_NUM,
    customer_id: ACCOUNT_UUID,
    contact_id: null,
    opportunity_id: null,
    type: "note",
    subject: "alpha",
    body: NOTE_BODY,
    created_by: "mike",
    created_at: "2026-09-16T05:00:00.000Z",
    updated_at: "2026-09-16T05:00:00.000Z",
  });
}

function resetState(scope?: CrmBookScope) {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  activityStore.length = 0;
  gate.tenantId = TENANT_A;
  gate.companyTag = "yb";
  gate.isMaster = false;
  gate.scope = scope || BOOK_SCOPE;
  seedAlphaNote();
}

function getActivity(opts: { entityType?: string; entityId?: string; nteCustomerId?: string }) {
  const params = new URLSearchParams();
  if (opts.entityType) params.set("entityType", opts.entityType);
  if (opts.entityId) params.set("entityId", opts.entityId);
  if (opts.nteCustomerId) params.set("nteCustomerId", opts.nteCustomerId);
  const qs = params.toString();
  return GET(new Request("http://local.test/api/crm/activity" + (qs ? "?" + qs : "")));
}

function queriedActivities(): boolean {
  return sqlCalls.some(function (call) {
    return /FROM public\.crm_activities/i.test(call.text);
  });
}

function lookedUp(key: string, scope: CrmBookScope): boolean {
  return lookupCalls.some(function (call) {
    return call.accountKey === key && call.scope === scope;
  });
}

function hasAlphaNote(body: { notes?: Array<{ body?: string }> }): boolean {
  return Array.isArray(body.notes) && body.notes.some(function (row) {
    return row.body === NOTE_BODY;
  });
}

test("salesperson A GET account notes by uuid is 200; salesperson B is 404 same as missing", async function () {
  resetState(BOOK_SCOPE);
  const allowed = await getActivity({ entityType: "account", entityId: ACCOUNT_UUID });
  const allowedBody = await allowed.json();
  assert.equal(allowed.status, 200);
  assert.equal(hasAlphaNote(allowedBody), true);
  assert.equal(lookedUp(ACCOUNT_UUID, BOOK_SCOPE), true);

  resetState(OTHER_SALESPERSON);
  const missing = await getActivity({ entityType: "account", entityId: MISSING_UUID });
  const denied = await getActivity({ entityType: "account", entityId: ACCOUNT_UUID });
  const missingBody = await missing.json();
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(JSON.stringify(deniedBody).indexOf(NOTE_BODY) < 0, true);
  assert.equal(JSON.stringify(deniedBody).indexOf(ACCOUNT_UUID) < 0, true);
  assert.equal(lookedUp(ACCOUNT_UUID, OTHER_SALESPERSON), true);
  assert.equal(queriedActivities(), false);
});

test("salesperson A GET account notes by customer number is 200; salesperson B is 404 same as missing", async function () {
  resetState(BOOK_SCOPE);
  const allowed = await getActivity({ entityType: "account", entityId: CUST_NUM });
  const allowedBody = await allowed.json();
  assert.equal(allowed.status, 200);
  assert.equal(hasAlphaNote(allowedBody), true);
  assert.equal(lookedUp(CUST_NUM, BOOK_SCOPE), true);

  resetState(OTHER_SALESPERSON);
  const missing = await getActivity({ entityType: "account", entityId: MISSING_CUST_NUM });
  const denied = await getActivity({ entityType: "account", entityId: CUST_NUM });
  const missingBody = await missing.json();
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(JSON.stringify(deniedBody).indexOf(NOTE_BODY) < 0, true);
  assert.equal(JSON.stringify(deniedBody).indexOf(CUST_NUM) < 0, true);
  assert.equal(lookedUp(CUST_NUM, OTHER_SALESPERSON), true);
  assert.equal(queriedActivities(), false);
});

test("cross-tenant GET account notes by uuid is 404 same as missing", async function () {
  resetState(BOOK_SCOPE);
  const missing = await getActivity({ entityType: "account", entityId: MISSING_UUID });
  const missingBody = await missing.json();
  gate.tenantId = TENANT_B;
  lookupCalls.length = 0;
  sqlCalls.length = 0;
  const denied = await getActivity({ entityType: "account", entityId: ACCOUNT_UUID });
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(lookedUp(ACCOUNT_UUID, BOOK_SCOPE), true);
  assert.equal(queriedActivities(), false);
});

test("cross-tenant GET account notes by customer number is 404 same as missing", async function () {
  resetState(BOOK_SCOPE);
  const missing = await getActivity({ entityType: "account", entityId: MISSING_CUST_NUM });
  const missingBody = await missing.json();
  gate.tenantId = TENANT_B;
  lookupCalls.length = 0;
  sqlCalls.length = 0;
  const denied = await getActivity({ entityType: "account", entityId: CUST_NUM });
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(lookedUp(CUST_NUM, BOOK_SCOPE), true);
  assert.equal(queriedActivities(), false);
});

test("master GET account notes by uuid and customer number is 200", async function () {
  resetState(MASTER_SCOPE);
  gate.isMaster = true;
  const byUuid = await getActivity({ entityType: "account", entityId: ACCOUNT_UUID });
  const uuidBody = await byUuid.json();
  assert.equal(byUuid.status, 200);
  assert.equal(hasAlphaNote(uuidBody), true);
  assert.equal(lookedUp(ACCOUNT_UUID, MASTER_SCOPE), true);

  lookupCalls.length = 0;
  const byCust = await getActivity({ entityType: "account", entityId: CUST_NUM });
  const custBody = await byCust.json();
  assert.equal(byCust.status, 200);
  assert.equal(hasAlphaNote(custBody), true);
  assert.equal(lookedUp(CUST_NUM, MASTER_SCOPE), true);
});

test("GET account notes by nteCustomerId is 404 out of book, same body as missing", async function () {
  resetState(OTHER_SALESPERSON);
  const missing = await getActivity({ nteCustomerId: MISSING_CUST_NUM });
  const denied = await getActivity({ nteCustomerId: CUST_NUM });
  const missingBody = await missing.json();
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(lookedUp(CUST_NUM, OTHER_SALESPERSON), true);
  assert.equal(queriedActivities(), false);
});

test("listCrmActivity without scope is a typed 400 and does not query crm_activities", async function () {
  resetState(BOOK_SCOPE);
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  await assert.rejects(
    function () {
      return activity.listCrmActivity({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: null,
        entityType: "account",
        entityId: ACCOUNT_UUID,
      });
    },
    function (err: unknown) {
      assert.equal(isClientError(err), true);
      if (isClientError(err)) {
        assert.equal(err.status, 400);
        assert.equal(err.message, "scope is required");
      }
      return true;
    }
  );
  assert.equal(lookupCalls.length, 0);
  assert.equal(queriedActivities(), false);
});
