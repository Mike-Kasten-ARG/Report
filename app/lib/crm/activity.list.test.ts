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
const CONTACT_UUID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const OPP_UUID = "f1e2d3c4-b5a6-4987-8654-3210fedcba98";
const BETA_CONTACT_UUID = "b1b2c3d4-e5f6-7890-abcd-ef1234567891";
const BETA_OPP_UUID = "c1e2d3c4-b5a6-4987-8654-3210fedcba99";
const NOTE_BODY = "alpha account note";
const CONTACT_BODY = "alpha contact note";
const OPP_BODY = "alpha opportunity note";
const BETA_BODY = "beta account note";
const BETA_CONTACT_BODY = "beta contact note";
const BETA_OPP_BODY = "beta opportunity note";
const LEGACY_BODY = "legacy uuid account note";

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
const BOTH_BOOK: CrmBookScope = {
  role: "salesperson",
  salesmanKeys: ["H", "CT"],
  customerNums: [CUST_NUM, OTHER_CUST_NUM],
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
let bypassAccountSqlFilter = false;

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

function inParams(sql: string, column: string, params: unknown[]): string[] {
  const re = new RegExp(column + "::text IN \\(([^)]+)\\)", "gi");
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    const placeholders = match[1].match(/\$(\d+)/g) || [];
    for (let i = 0; i < placeholders.length; i++) {
      out.push(String(params[Number(placeholders[i].slice(1)) - 1] || "").trim());
    }
  }
  return out;
}

function anyParams(sql: string, column: string, params: unknown[]): string[] {
  const re = new RegExp(column + "::text = ANY\\(\\$(\\d+)(?:::[^)]*)?\\)", "gi");
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    const value = params[Number(match[1]) - 1];
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) out.push(String(value[i] == null ? "" : value[i]).trim());
    } else if (value != null && value !== "") {
      out.push(String(value).trim());
    }
  }
  return out;
}

function limitFromSql(sql: string, params: unknown[]): number | null {
  const match = sql.match(/LIMIT \$(\d+)/i);
  if (!match) return null;
  const value = Number(params[Number(match[1]) - 1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}


function selectActivities(sql: string, params: unknown[]): StoredRow[] {
  if (/\bFALSE\b/.test(sql)) return [];
  const tenants = tenantParams(sql, params);
  const accountKeys = eqParams(sql, "account_cust_num", params)
    .concat(eqParams(sql, "customer_id", params))
    .concat(inParams(sql, "account_cust_num", params))
    .concat(inParams(sql, "customer_id", params))
    .concat(anyParams(sql, "account_cust_num", params))
    .concat(anyParams(sql, "customer_id", params));
  const contactIds = eqParams(sql, "contact_id", params);
  const oppIds = eqParams(sql, "opportunity_id", params);
  const out: StoredRow[] = [];
  for (let i = 0; i < activityStore.length; i++) {
    const row = activityStore[i];
    if (tenants.length && tenants.indexOf(String(row.tenant_id || "")) < 0) continue;
    if (!bypassAccountSqlFilter && accountKeys.length) {
      const keys = [String(row.account_cust_num || ""), String(row.customer_id || "")];
      let hit = false;
      for (let k = 0; k < accountKeys.length; k++) {
        if (keys.indexOf(accountKeys[k]) >= 0) hit = true;
      }
      if (!hit) continue;
    }
    if (contactIds.length && contactIds.indexOf(String(row.contact_id || "")) < 0) continue;
    if (oppIds.length && oppIds.indexOf(String(row.opportunity_id || "")) < 0) continue;
    out.push(row);
  }
  const byCreated = /ORDER BY\s+created_at\s+DESC/i.test(sql);
  const byId = /created_at\s+DESC\s*,\s*id\s+DESC/i.test(sql);
  if (byCreated) {
    out.sort(function (a, b) {
      const aCreated = String(a.created_at || "");
      const bCreated = String(b.created_at || "");
      if (aCreated < bCreated) return 1;
      if (aCreated > bCreated) return -1;
      if (!byId) return 0;
      const aId = String(a.id || "");
      const bId = String(b.id || "");
      if (aId < bId) return 1;
      if (aId > bId) return -1;
      return 0;
    });
  }
  const limit = limitFromSql(sql, params);
  return limit == null ? out : out.slice(0, limit);
}

function createMockSql() {
  async function query(text: string, params: unknown[] = []) {
    sqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) return activityColumns();
    if (/FROM public\.crm_activities/i.test(text)) {
      const rows = selectActivities(text, params);
      if (/MAX\(/i.test(text)) {
        let max: string | null = null;
        for (let i = 0; i < rows.length; i++) {
          const stamp = String(rows[i].created_at || "");
          if (stamp && (!max || stamp > max)) max = stamp;
        }
        return [{ last_touch_at: max }];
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
    listCrmAccounts: function (opts: { scope?: CrmBookScope | null }) {
      const nums = opts.scope && opts.scope.customerNums;
      if (nums == null) return [ACCOUNT, OTHER_ACCOUNT];
      const out: CrmAccount[] = [];
      if (nums.indexOf(CUST_NUM) >= 0) out.push(ACCOUNT);
      if (nums.indexOf(OTHER_CUST_NUM) >= 0) out.push(OTHER_ACCOUNT);
      return out;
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

function seedNote(partial: StoredRow) {
  activityStore.push({
    id: partial.id,
    tenant_id: partial.tenant_id || TENANT_A,
    account_cust_num: partial.account_cust_num,
    customer_id: partial.customer_id,
    contact_id: partial.contact_id == null ? null : partial.contact_id,
    opportunity_id: partial.opportunity_id == null ? null : partial.opportunity_id,
    type: partial.type || "note",
    subject: partial.subject || "",
    body: partial.body,
    created_by: "mike",
    created_at: partial.created_at || "2026-09-16T05:00:00.000Z",
    updated_at: partial.updated_at || partial.created_at || "2026-09-16T05:00:00.000Z",
  });
}

function seedAlphaNote() {
  seedNote({
    id: "note-alpha",
    account_cust_num: CUST_NUM,
    customer_id: ACCOUNT_UUID,
    body: NOTE_BODY,
    subject: "alpha",
    created_at: "2026-09-16T05:00:00.000Z",
  });
  seedNote({
    id: "note-contact",
    account_cust_num: CUST_NUM,
    customer_id: ACCOUNT_UUID,
    contact_id: CONTACT_UUID,
    body: CONTACT_BODY,
    subject: "contact",
    created_at: "2026-09-15T05:00:00.000Z",
  });
  seedNote({
    id: "note-opp",
    account_cust_num: CUST_NUM,
    customer_id: ACCOUNT_UUID,
    opportunity_id: OPP_UUID,
    body: OPP_BODY,
    subject: "opp",
    created_at: "2026-09-14T05:00:00.000Z",
  });
  seedNote({
    id: "note-legacy",
    account_cust_num: ACCOUNT_UUID,
    customer_id: ACCOUNT_UUID,
    body: LEGACY_BODY,
    subject: "legacy",
    created_at: "2026-09-12T05:00:00.000Z",
  });
  seedNote({
    id: "note-beta",
    account_cust_num: OTHER_CUST_NUM,
    customer_id: OTHER_ACCOUNT_UUID,
    body: BETA_BODY,
    subject: "beta",
    created_at: "2026-09-10T05:00:00.000Z",
  });
  seedNote({
    id: "note-beta-contact",
    account_cust_num: OTHER_CUST_NUM,
    customer_id: OTHER_ACCOUNT_UUID,
    contact_id: BETA_CONTACT_UUID,
    body: BETA_CONTACT_BODY,
    subject: "beta-contact",
    created_at: "2026-09-09T05:00:00.000Z",
  });
  seedNote({
    id: "note-beta-opp",
    account_cust_num: OTHER_CUST_NUM,
    customer_id: OTHER_ACCOUNT_UUID,
    opportunity_id: BETA_OPP_UUID,
    body: BETA_OPP_BODY,
    subject: "beta-opp",
    created_at: "2026-09-08T05:00:00.000Z",
  });
}

function resetState(scope?: CrmBookScope) {
  activity.resetCrmActivityColumnsForTests();
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  activityStore.length = 0;
  bypassAccountSqlFilter = false;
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

function hasNoteBody(body: { notes?: Array<{ body?: string }> }, text: string): boolean {
  return Array.isArray(body.notes) && body.notes.some(function (row) {
    return row.body === text;
  });
}

function hasAlphaNote(body: { notes?: Array<{ body?: string }> }): boolean {
  return hasNoteBody(body, NOTE_BODY);
}

function dumpedHasANotes(dumped: string): boolean {
  return (
    dumped.indexOf(NOTE_BODY) >= 0 ||
    dumped.indexOf(CONTACT_BODY) >= 0 ||
    dumped.indexOf(OPP_BODY) >= 0 ||
    dumped.indexOf(LEGACY_BODY) >= 0
  );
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

test("listCrmActivity without an account key still 400s when scope is missing", async function () {
  resetState(BOOK_SCOPE);
  sqlCalls.length = 0;
  lookupCalls.length = 0;
  await assert.rejects(
    function () {
      return activity.listCrmActivity({ tenantId: TENANT_A, companyTag: "yb", scope: null, limit: 8 });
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

test("salesperson A GET account notes by nteCustomerId without entityId is 200; B is 404 same as missing", async function () {
  resetState(BOOK_SCOPE);
  const allowed = await getActivity({ entityType: "account", nteCustomerId: CUST_NUM });
  const allowedBody = await allowed.json();
  assert.equal(allowed.status, 200);
  assert.equal(hasAlphaNote(allowedBody), true);
  assert.equal(lookedUp(CUST_NUM, BOOK_SCOPE), true);

  resetState(OTHER_SALESPERSON);
  const missing = await getActivity({ entityType: "account", nteCustomerId: MISSING_CUST_NUM });
  const denied = await getActivity({ entityType: "account", nteCustomerId: CUST_NUM });
  const missingBody = await missing.json();
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(lookedUp(CUST_NUM, OTHER_SALESPERSON), true);
  assert.equal(queriedActivities(), false);
});

test("salesperson B GET all / accounts chip / invalid entityType omits A's notes; A still sees them", async function () {
  resetState(BOOK_SCOPE);
  const allA = await getActivity({});
  const accountsA = await getActivity({ entityType: "account" });
  const bogusA = await getActivity({ entityType: "not-an-entity" });
  const allABody = await allA.json();
  const accountsABody = await accountsA.json();
  const bogusABody = await bogusA.json();
  assert.equal(allA.status, 200);
  assert.equal(accountsA.status, 200);
  assert.equal(bogusA.status, 200);
  assert.equal(hasAlphaNote(allABody), true);
  assert.equal(hasNoteBody(allABody, CONTACT_BODY), true);
  assert.equal(hasNoteBody(allABody, OPP_BODY), true);
  assert.equal(hasNoteBody(allABody, LEGACY_BODY), true);
  assert.equal(hasAlphaNote(accountsABody), true);
  assert.equal(hasNoteBody(accountsABody, LEGACY_BODY), true);
  assert.equal(hasAlphaNote(bogusABody), true);
  assert.equal(hasNoteBody(bogusABody, LEGACY_BODY), true);

  resetState(OTHER_SALESPERSON);
  const allB = await getActivity({});
  const accountsB = await getActivity({ entityType: "account" });
  const bogusB = await getActivity({ entityType: "not-an-entity" });
  const allBBody = await allB.json();
  const accountsBBody = await accountsB.json();
  const bogusBBody = await bogusB.json();
  assert.equal(allB.status, 200);
  assert.equal(accountsB.status, 200);
  assert.equal(bogusB.status, 200);
  assert.equal(hasNoteBody(allBBody, BETA_BODY), true);
  assert.equal(dumpedHasANotes(JSON.stringify(allBBody)), false);
  assert.equal(dumpedHasANotes(JSON.stringify(accountsBBody)), false);
  assert.equal(dumpedHasANotes(JSON.stringify(bogusBBody)), false);
});

test("salesperson B GET contact and opportunity notes omits A's parent-account notes", async function () {
  resetState(BOOK_SCOPE);
  const contactA = await getActivity({ entityType: "contact", entityId: CONTACT_UUID });
  const oppA = await getActivity({ entityType: "opportunity", entityId: OPP_UUID });
  const contactABody = await contactA.json();
  const oppABody = await oppA.json();
  assert.equal(contactA.status, 200);
  assert.equal(oppA.status, 200);
  assert.equal(hasNoteBody(contactABody, CONTACT_BODY), true);
  assert.equal(hasNoteBody(oppABody, OPP_BODY), true);

  resetState(OTHER_SALESPERSON);
  const contactB = await getActivity({ entityType: "contact", entityId: CONTACT_UUID });
  const oppB = await getActivity({ entityType: "opportunity", entityId: OPP_UUID });
  const contactBBody = await contactB.json();
  const oppBBody = await oppB.json();
  assert.equal(contactB.status, 200);
  assert.equal(oppB.status, 200);
  assert.equal(hasNoteBody(contactBBody, CONTACT_BODY), false);
  assert.equal(hasNoteBody(oppBBody, OPP_BODY), false);
  assert.equal(dumpedHasANotes(JSON.stringify(contactBBody)), false);
  assert.equal(dumpedHasANotes(JSON.stringify(oppBBody)), false);
});

test("salesperson B GET contact or opportunity notes by A's nteCustomerId is 404 same as missing", async function () {
  resetState(BOOK_SCOPE);
  const contactA = await getActivity({ entityType: "contact", nteCustomerId: CUST_NUM });
  const oppA = await getActivity({ entityType: "opportunity", nteCustomerId: CUST_NUM });
  const contactABody = await contactA.json();
  const oppABody = await oppA.json();
  assert.equal(contactA.status, 200);
  assert.equal(oppA.status, 200);
  assert.equal(hasNoteBody(contactABody, CONTACT_BODY), true);
  assert.equal(hasNoteBody(oppABody, OPP_BODY), true);

  resetState(OTHER_SALESPERSON);
  const missing = await getActivity({ nteCustomerId: MISSING_CUST_NUM });
  const contactDenied = await getActivity({ entityType: "contact", nteCustomerId: CUST_NUM });
  const oppDenied = await getActivity({ entityType: "opportunity", nteCustomerId: CUST_NUM });
  const missingBody = await missing.json();
  const contactBody = await contactDenied.json();
  const oppBody = await oppDenied.json();
  assert.equal(missing.status, 404);
  assert.equal(contactDenied.status, 404);
  assert.equal(oppDenied.status, 404);
  assert.deepEqual(contactBody, missingBody);
  assert.deepEqual(oppBody, missingBody);
  assert.equal(contactBody.error, "Account not found");
  assert.equal(lookedUp(CUST_NUM, OTHER_SALESPERSON), true);
  assert.equal(queriedActivities(), false);
});

test("master GET all notes still sees A's account notes", async function () {
  resetState(MASTER_SCOPE);
  gate.isMaster = true;
  const res = await getActivity({});
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(hasAlphaNote(body), true);
  assert.equal(hasNoteBody(body, CONTACT_BODY), true);
  assert.equal(hasNoteBody(body, OPP_BODY), true);
});

test("crmActivityLastTouch is book-gated without going through GET", async function () {
  resetState(BOOK_SCOPE);
  const aTouch = await activity.crmActivityLastTouch({
    tenantId: TENANT_A,
    companyTag: "yb",
    scope: BOOK_SCOPE,
  });
  const bTouch = await activity.crmActivityLastTouch({
    tenantId: TENANT_A,
    companyTag: "yb",
    scope: OTHER_SALESPERSON,
  });
  assert.equal(aTouch, "2026-09-16T05:00:00.000Z");
  assert.equal(bTouch, "2026-09-10T05:00:00.000Z");
  assert.notEqual(bTouch, aTouch);

  await assert.rejects(
    function () {
      return activity.crmActivityLastTouch({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: OTHER_SALESPERSON,
        entityType: "account",
        entityId: ACCOUNT_UUID,
      });
    },
    function (err: unknown) {
      assert.equal(isClientError(err), true);
      if (isClientError(err)) {
        assert.equal(err.status, 404);
        assert.equal(err.message, "Account not found");
      }
      return true;
    }
  );
});

test("caller-supplied accountKeys cannot bypass the book filter", async function () {
  resetState(OTHER_SALESPERSON);
  const notes = await activity.listCrmActivity({
    tenantId: TENANT_A,
    companyTag: "yb",
    scope: OTHER_SALESPERSON,
    accountKeys: [ACCOUNT_UUID, CUST_NUM],
    limit: 8,
  });
  assert.equal(
    notes.some(function (row) {
      return row.body === NOTE_BODY || row.body === CONTACT_BODY || row.body === OPP_BODY || row.body === LEGACY_BODY;
    }),
    false
  );
  assert.equal(
    notes.some(function (row) {
      return row.body === BETA_BODY;
    }),
    true
  );
});

test("homepage-style listCrmActivity call omits A's notes for salesperson B", async function () {
  resetState(OTHER_SALESPERSON);
  const notes = await activity.listCrmActivity({
    tenantId: TENANT_A,
    companyTag: "yb",
    scope: OTHER_SALESPERSON,
    limit: 8,
  });
  assert.equal(
    notes.some(function (row) {
      return row.body === BETA_BODY;
    }),
    true
  );
  assert.equal(
    notes.some(function (row) {
      return row.body === NOTE_BODY || row.body === CONTACT_BODY || row.body === OPP_BODY || row.body === LEGACY_BODY;
    }),
    false
  );
});

test("salesperson GET by customer number also finds legacy uuid-keyed notes", async function () {
  resetState(BOOK_SCOPE);
  const byId = await getActivity({ entityType: "account", entityId: CUST_NUM });
  const byNte = await getActivity({ entityType: "account", nteCustomerId: CUST_NUM });
  const byIdBody = await byId.json();
  const byNteBody = await byNte.json();
  assert.equal(byId.status, 200);
  assert.equal(byNte.status, 200);
  assert.equal(hasAlphaNote(byIdBody), true);
  assert.equal(hasNoteBody(byIdBody, LEGACY_BODY), true);
  assert.equal(hasAlphaNote(byNteBody), true);
  assert.equal(hasNoteBody(byNteBody, LEGACY_BODY), true);
});

function isAccountNotFound(err: unknown): boolean {
  assert.equal(isClientError(err), true);
  if (isClientError(err)) {
    assert.equal(err.status, 404);
    assert.equal(err.message, "Account not found");
  }
  return true;
}

test("salesperson B mixed entityId of A with own nteCustomerId is 404 for list and lastTouch", async function () {
  resetState(OTHER_SALESPERSON);
  const missing = await getActivity({ entityType: "account", entityId: MISSING_UUID });
  const missingBody = await missing.json();
  lookupCalls.length = 0;
  sqlCalls.length = 0;

  const denied = await getActivity({
    entityType: "account",
    entityId: ACCOUNT_UUID,
    nteCustomerId: OTHER_CUST_NUM,
  });
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(JSON.stringify(deniedBody).indexOf(NOTE_BODY) < 0, true);
  assert.equal(JSON.stringify(deniedBody).indexOf(ACCOUNT_UUID) < 0, true);
  assert.equal(lookedUp(OTHER_CUST_NUM, OTHER_SALESPERSON), true);
  assert.equal(lookedUp(ACCOUNT_UUID, OTHER_SALESPERSON), true);
  assert.equal(queriedActivities(), false);

  await assert.rejects(
    function () {
      return activity.crmActivityLastTouch({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: OTHER_SALESPERSON,
        entityType: "account",
        entityId: ACCOUNT_UUID,
        nteCustomerId: OTHER_CUST_NUM,
      });
    },
    isAccountNotFound
  );
});

test("salesperson B mixed entityId of A's custnum with own uuid nteCustomerId is 404 for list and lastTouch", async function () {
  resetState(OTHER_SALESPERSON);
  const missing = await getActivity({ entityType: "account", entityId: MISSING_CUST_NUM });
  const missingBody = await missing.json();
  lookupCalls.length = 0;
  sqlCalls.length = 0;

  const denied = await getActivity({
    entityType: "account",
    entityId: CUST_NUM,
    nteCustomerId: OTHER_ACCOUNT_UUID,
  });
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(JSON.stringify(deniedBody).indexOf(NOTE_BODY) < 0, true);
  assert.equal(JSON.stringify(deniedBody).indexOf(CUST_NUM) < 0, true);
  assert.equal(lookedUp(OTHER_ACCOUNT_UUID, OTHER_SALESPERSON), true);
  assert.equal(lookedUp(CUST_NUM, OTHER_SALESPERSON), true);
  assert.equal(queriedActivities(), false);

  await assert.rejects(
    function () {
      return activity.crmActivityLastTouch({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: OTHER_SALESPERSON,
        entityType: "account",
        entityId: CUST_NUM,
        nteCustomerId: OTHER_ACCOUNT_UUID,
      });
    },
    isAccountNotFound
  );
});

test("salesperson A and master mixed own uuid plus custnum still see notes", async function () {
  resetState(BOOK_SCOPE);
  const byUuidCust = await getActivity({
    entityType: "account",
    entityId: ACCOUNT_UUID,
    nteCustomerId: CUST_NUM,
  });
  const byCustUuid = await getActivity({
    entityType: "account",
    entityId: CUST_NUM,
    nteCustomerId: ACCOUNT_UUID,
  });
  const uuidCustBody = await byUuidCust.json();
  const custUuidBody = await byCustUuid.json();
  assert.equal(byUuidCust.status, 200);
  assert.equal(byCustUuid.status, 200);
  assert.equal(hasAlphaNote(uuidCustBody), true);
  assert.equal(hasAlphaNote(custUuidBody), true);
  assert.equal(hasNoteBody(uuidCustBody, LEGACY_BODY), true);

  const aTouch = await activity.crmActivityLastTouch({
    tenantId: TENANT_A,
    companyTag: "yb",
    scope: BOOK_SCOPE,
    entityType: "account",
    entityId: ACCOUNT_UUID,
    nteCustomerId: CUST_NUM,
  });
  assert.equal(aTouch, "2026-09-16T05:00:00.000Z");

  resetState(MASTER_SCOPE);
  gate.isMaster = true;
  const master = await getActivity({
    entityType: "account",
    entityId: ACCOUNT_UUID,
    nteCustomerId: CUST_NUM,
  });
  const masterBody = await master.json();
  assert.equal(master.status, 200);
  assert.equal(hasAlphaNote(masterBody), true);
  const masterTouch = await activity.crmActivityLastTouch({
    tenantId: TENANT_A,
    companyTag: "yb",
    scope: MASTER_SCOPE,
    entityType: "account",
    entityId: ACCOUNT_UUID,
    nteCustomerId: CUST_NUM,
  });
  assert.equal(masterTouch, "2026-09-16T05:00:00.000Z");
});

test("unscoped activity list binds book keys with ANY not one placeholder per custnum", async function () {
  resetState(BOOK_SCOPE);
  await getActivity({});
  const call = sqlCalls.find(function (row) {
    return /FROM public\.crm_activities/i.test(row.text) && !/MAX\(/i.test(row.text);
  });
  assert.equal(!!call, true);
  if (call) {
    assert.match(call.text, /account_cust_num::text = ANY\(\$\d+::text\[\]\)/);
    assert.match(call.text, /customer_id::text = ANY\(\$\d+::text\[\]\)/);
    const bookParam = call.params.find(function (value) {
      return Array.isArray(value) && value.indexOf(CUST_NUM) >= 0;
    });
    assert.equal(Array.isArray(bookParam), true);
  }
});

test("two in-book accounts named by mixed keys are 404 same as missing for list and lastTouch", async function () {
  resetState(BOTH_BOOK);
  const missing = await getActivity({ entityType: "account", entityId: MISSING_UUID });
  const missingBody = await missing.json();
  lookupCalls.length = 0;
  sqlCalls.length = 0;

  const denied = await getActivity({
    entityType: "account",
    entityId: ACCOUNT_UUID,
    nteCustomerId: OTHER_CUST_NUM,
  });
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(JSON.stringify(deniedBody).indexOf(NOTE_BODY) < 0, true);
  assert.equal(JSON.stringify(deniedBody).indexOf(BETA_BODY) < 0, true);
  assert.equal(JSON.stringify(deniedBody).indexOf(ACCOUNT_UUID) < 0, true);
  assert.equal(JSON.stringify(deniedBody).indexOf(OTHER_CUST_NUM) < 0, true);
  assert.equal(lookedUp(ACCOUNT_UUID, BOTH_BOOK), true);
  assert.equal(lookedUp(OTHER_CUST_NUM, BOTH_BOOK), true);
  assert.equal(queriedActivities(), false);

  await assert.rejects(
    function () {
      return activity.listCrmActivity({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: BOTH_BOOK,
        entityType: "account",
        entityId: ACCOUNT_UUID,
        nteCustomerId: OTHER_CUST_NUM,
      });
    },
    isAccountNotFound
  );
  await assert.rejects(
    function () {
      return activity.crmActivityLastTouch({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: BOTH_BOOK,
        entityType: "account",
        entityId: ACCOUNT_UUID,
        nteCustomerId: OTHER_CUST_NUM,
      });
    },
    isAccountNotFound
  );
});

test("master mixed keys that name two different accounts are 404 same as missing for list and lastTouch", async function () {
  resetState(MASTER_SCOPE);
  gate.isMaster = true;
  const missing = await getActivity({ entityType: "account", entityId: MISSING_UUID });
  const missingBody = await missing.json();
  lookupCalls.length = 0;
  sqlCalls.length = 0;

  const denied = await getActivity({
    entityType: "account",
    entityId: ACCOUNT_UUID,
    nteCustomerId: OTHER_CUST_NUM,
  });
  const deniedBody = await denied.json();
  assert.equal(missing.status, 404);
  assert.equal(denied.status, 404);
  assert.deepEqual(deniedBody, missingBody);
  assert.equal(deniedBody.error, "Account not found");
  assert.equal(JSON.stringify(deniedBody).indexOf(NOTE_BODY) < 0, true);
  assert.equal(JSON.stringify(deniedBody).indexOf(BETA_BODY) < 0, true);
  assert.equal(lookedUp(ACCOUNT_UUID, MASTER_SCOPE), true);
  assert.equal(lookedUp(OTHER_CUST_NUM, MASTER_SCOPE), true);
  assert.equal(queriedActivities(), false);

  await assert.rejects(
    function () {
      return activity.listCrmActivity({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: MASTER_SCOPE,
        entityType: "account",
        entityId: ACCOUNT_UUID,
        nteCustomerId: OTHER_CUST_NUM,
      });
    },
    isAccountNotFound
  );
  await assert.rejects(
    function () {
      return activity.crmActivityLastTouch({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: MASTER_SCOPE,
        entityType: "account",
        entityId: ACCOUNT_UUID,
        nteCustomerId: OTHER_CUST_NUM,
      });
    },
    isAccountNotFound
  );
});

test("in-memory book filter drops out-of-book contact and opportunity notes SQL returned", async function () {
  resetState(BOOK_SCOPE);
  bypassAccountSqlFilter = true;
  let notes: Array<{ body: string }> = [];
  try {
    notes = await activity.listCrmActivity({
      tenantId: TENANT_A,
      companyTag: "yb",
      scope: BOOK_SCOPE,
    });
  } finally {
    bypassAccountSqlFilter = false;
  }
  const bodies = notes.map(function (row) {
    return row.body;
  });
  assert.equal(bodies.indexOf(NOTE_BODY) >= 0, true);
  assert.equal(bodies.indexOf(CONTACT_BODY) >= 0, true);
  assert.equal(bodies.indexOf(OPP_BODY) >= 0, true);
  assert.equal(bodies.indexOf(BETA_CONTACT_BODY) >= 0, false);
  assert.equal(bodies.indexOf(BETA_OPP_BODY) >= 0, false);
  assert.equal(queriedActivities(), true);
});

test("listCrmActivity ties on created_at sort by id DESC so the last card slot is stable", async function () {
  resetState(BOOK_SCOPE);
  activityStore.length = 0;
  sqlCalls.length = 0;
  const stamp = "2026-09-16T05:00:00.000Z";
  seedNote({
    id: "note-aaa",
    account_cust_num: CUST_NUM,
    customer_id: ACCOUNT_UUID,
    body: "aaa",
    created_at: stamp,
  });
  seedNote({
    id: "note-bbb",
    account_cust_num: CUST_NUM,
    customer_id: ACCOUNT_UUID,
    body: "bbb",
    created_at: stamp,
  });
  seedNote({
    id: "note-ccc",
    account_cust_num: CUST_NUM,
    customer_id: ACCOUNT_UUID,
    body: "ccc",
    created_at: stamp,
  });
  const notes = await activity.listCrmActivity({
    tenantId: TENANT_A,
    companyTag: "yb",
    scope: BOOK_SCOPE,
    limit: 2,
  });
  assert.deepEqual(
    notes.map(function (row) {
      return row.id;
    }),
    ["note-ccc", "note-bbb"]
  );
  const listCall = sqlCalls.find(function (row) {
    return /FROM public\.crm_activities/i.test(row.text) && /LIMIT/i.test(row.text);
  });
  assert.equal(!!listCall, true);
  if (listCall) {
    assert.match(listCall.text, /ORDER BY created_at DESC,\s*id DESC/i);
  }
});

test("whitespace or invalid entityType with an id is 400; no-id chip still lists", async function () {
  resetState(BOOK_SCOPE);
  const chip = await getActivity({ entityType: "account" });
  const chipBody = await chip.json();
  assert.equal(chip.status, 200);
  assert.equal(hasAlphaNote(chipBody), true);

  sqlCalls.length = 0;
  const invalid = await getActivity({ entityType: "not-an-entity", entityId: ACCOUNT_UUID });
  const invalidBody = await invalid.json();
  assert.equal(invalid.status, 400);
  assert.equal(invalidBody.error, "entityType must be account, contact, or opportunity");
  assert.equal(queriedActivities(), false);

  const whitespace = await getActivity({ entityType: "   ", entityId: ACCOUNT_UUID });
  const whitespaceBody = await whitespace.json();
  assert.equal(whitespace.status, 400);
  assert.equal(whitespaceBody.error, "entityType must be account, contact, or opportunity");
  assert.equal(queriedActivities(), false);

  await assert.rejects(
    function () {
      return activity.listCrmActivity({
        tenantId: TENANT_A,
        companyTag: "yb",
        scope: BOOK_SCOPE,
        entityType: "nope",
        entityId: ACCOUNT_UUID,
      });
    },
    function (err: unknown) {
      assert.equal(isClientError(err), true);
      if (isClientError(err)) {
        assert.equal(err.status, 400);
        assert.equal(err.message, "entityType must be account, contact, or opportunity");
      }
      return true;
    }
  );
});

test("crmActivityLastTouch in-memory filter drops an out-of-book SQL max", async function () {
  resetState(BOOK_SCOPE);
  seedNote({
    id: "note-beta-newer",
    account_cust_num: OTHER_CUST_NUM,
    customer_id: OTHER_ACCOUNT_UUID,
    body: "newer beta",
    created_at: "2026-12-01T05:00:00.000Z",
    updated_at: "2026-12-01T05:00:00.000Z",
  });
  bypassAccountSqlFilter = true;
  let touch = "";
  try {
    touch = await activity.crmActivityLastTouch({
      tenantId: TENANT_A,
      companyTag: "yb",
      scope: BOOK_SCOPE,
    });
  } finally {
    bypassAccountSqlFilter = false;
  }
  assert.equal(touch, "2026-09-16T05:00:00.000Z");
  assert.notEqual(touch, "2026-12-01T05:00:00.000Z");
});

test("in-memory book filter drops out-of-book account notes SQL returned", async function () {
  resetState(BOOK_SCOPE);
  bypassAccountSqlFilter = true;
  let notes: Array<{ body: string }> = [];
  try {
    notes = await activity.listCrmActivity({
      tenantId: TENANT_A,
      companyTag: "yb",
      scope: BOOK_SCOPE,
    });
  } finally {
    bypassAccountSqlFilter = false;
  }
  const bodies = notes.map(function (row) {
    return row.body;
  });
  assert.equal(bodies.indexOf(NOTE_BODY) >= 0, true);
  assert.equal(bodies.indexOf(LEGACY_BODY) >= 0, true);
  assert.equal(bodies.indexOf(BETA_BODY) >= 0, false);
  assert.equal(queriedActivities(), true);
});

