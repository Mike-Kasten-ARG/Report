import assert from "node:assert/strict";
import { before, test } from "node:test";
import { mock } from "node:test";
import type { CrmBookScope } from "../auth/crmRoles";
import { isClientError } from "../http/clientError";

const TENANT_A = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const CUST_NUM = "1001";
const OTHER_CUST_NUM = "1002";
const ACCOUNT_UUID = "15f130a1-65a2-45c3-8368-7c6f2acca868";
const RAW_UNRESOLVED = "raw-unresolved-key";
const IN_BOOK_OPP = "opp-in-book";
const OUT_BOOK_OPP = "opp-out-of-book";
const IN_BOOK_BODY = "in-book follow-up";

const BOOK_SCOPE: CrmBookScope = {
  role: "salesperson",
  salesmanKeys: ["H"],
  customerNums: [CUST_NUM],
};
const MASTER_SCOPE: CrmBookScope = {
  role: "master",
  salesmanKeys: null,
  customerNums: null,
};

type SqlCall = { text: string; params: unknown[] };
const sqlCalls: SqlCall[] = [];
type StoredRow = Record<string, unknown>;
const activityStore: StoredRow[] = [];
let accountLookupMode: "resolve" | "null" | "throw" = "resolve";
const accountLookups: unknown[] = [];

function activityColumns(): Record<string, unknown>[] {
  return [
    "id",
    "tenant_id",
    "account_cust_num",
    "opportunity_id",
    "type",
    "body",
    "follow_up_at",
    "created_by",
    "created_at",
  ].map(function (name) {
    return { column_name: name };
  });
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

function inParams(sql: string, column: string, params: unknown[]): string[] {
  const re = new RegExp("TRIM\\(" + column + "::text\\) IN \\(([^)]+)\\)", "gi");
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

function limitValue(sql: string, params: unknown[]): number {
  const match = sql.match(/LIMIT \$(\d+)/i);
  if (!match) return activityStore.length;
  const value = Number(params[Number(match[1]) - 1]);
  return Number.isFinite(value) && value > 0 ? value : activityStore.length;
}

function selectActivities(sql: string, params: unknown[]): StoredRow[] {
  if (/\bFALSE\b/.test(sql)) return [];
  const tenants = tenantParams(sql, params);
  const accountKeys = eqParams(sql, "account_cust_num", params);
  const oppIds = inParams(sql, "opportunity_id", params).concat(eqParams(sql, "opportunity_id", params));
  const out: StoredRow[] = [];
  for (let i = 0; i < activityStore.length; i++) {
    const row = activityStore[i];
    if (tenants.length && tenants.indexOf(String(row.tenant_id || "")) < 0) continue;
    if (accountKeys.length) {
      if (accountKeys.indexOf(String(row.account_cust_num || "")) < 0) continue;
    }
    if (oppIds.length && oppIds.indexOf(String(row.opportunity_id || "")) < 0) continue;
    out.push(row);
  }
  out.sort(function (a, b) {
    return String(a.follow_up_at || "").localeCompare(String(b.follow_up_at || ""));
  });
  return out.slice(0, limitValue(sql, params));
}

function createMockSql() {
  async function query(text: string, params: unknown[] = []) {
    sqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) {
      if (/table_name = 'crm_opportunities'/i.test(text)) return [];
      return activityColumns();
    }
    if (/FROM public\.crm_activities/i.test(text)) {
      const rows = selectActivities(text, params);
      if (/MAX\(/i.test(text)) {
        const byOpp: Record<string, string> = {};
        for (let i = 0; i < rows.length; i++) {
          const opp = String(rows[i].opportunity_id || "").trim();
          const stamp = String(rows[i].created_at || "");
          if (!opp || !stamp) continue;
          if (!byOpp[opp] || stamp > byOpp[opp]) byOpp[opp] = stamp;
        }
        const grouped: Record<string, unknown>[] = [];
        const ids = Object.keys(byOpp);
        for (let i = 0; i < ids.length; i++) {
          grouped.push({ opportunity_id: ids[i], last_activity_at: byOpp[ids[i]] });
        }
        return grouped;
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

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getCrmSql: function () {
      return createMockSql();
    },
  },
});

async function mockCrmAccountLookup(opts: {
  nteCustomerId?: unknown;
  accountKey?: unknown;
  scope?: CrmBookScope | null;
}) {
  accountLookups.push(opts);
  if (accountLookupMode === "throw") throw new Error("account lookup failed");
  if (accountLookupMode === "null") return null;
  const key = String(opts.accountKey || opts.nteCustomerId || "").trim();
  if (key !== CUST_NUM && key !== ACCOUNT_UUID) return null;
  const nums = opts.scope && opts.scope.customerNums;
  if (nums && nums.indexOf(CUST_NUM) < 0) return null;
  return {
    nteCustomerId: ACCOUNT_UUID,
    name: "Acme",
    accountNumber: CUST_NUM,
    informCustomerId: CUST_NUM,
    status: "Active",
    phone: "",
    email: "",
    creditHold: false,
  };
}

mock.module(new URL("./accounts.ts", import.meta.url).href, {
  namedExports: {
    getCrmAccount: mockCrmAccountLookup,
    getCrmAccountByIdOrCustNum: mockCrmAccountLookup,
  },
});

let mvp: typeof import("./activitiesMvp.ts");

before(async function () {
  mvp = await import("./activitiesMvp.ts");
});

function queriedActivities(): boolean {
  return sqlCalls.some(function (call) {
    return /FROM public\.crm_activities/i.test(call.text);
  });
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

function seedRow(partial: StoredRow) {
  activityStore.push({
    id: partial.id,
    tenant_id: partial.tenant_id || TENANT_A,
    account_cust_num: partial.account_cust_num,
    opportunity_id: partial.opportunity_id == null ? null : partial.opportunity_id,
    type: partial.type || "call",
    body: partial.body || "ping",
    follow_up_at: partial.follow_up_at || "2026-11-19T12:00:00.000Z",
    created_by: "mike",
    created_at: partial.created_at || partial.follow_up_at || "2026-11-19T12:00:00.000Z",
  });
}

function resetState() {
  mvp.resetCrmFollowUpColumnsForTests();
  sqlCalls.length = 0;
  accountLookups.length = 0;
  activityStore.length = 0;
  accountLookupMode = "resolve";
}

test("withExpandedAccountKeys fail-closed does not bind an unresolved key", async function () {
  resetState();
  accountLookupMode = "null";
  seedRow({
    id: "act-raw",
    account_cust_num: RAW_UNRESOLVED,
    body: "should not leak",
    follow_up_at: "2026-11-01T12:00:00.000Z",
  });
  const rows = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: RAW_UNRESOLVED,
    limit: 10,
    scope: BOOK_SCOPE,
  });
  assert.equal(rows.length, 0);
  assert.equal(sqlBoundRawKey(RAW_UNRESOLVED), false);
  assert.equal(accountLookups.length >= 1, true);
});

test("withExpandedAccountKeys fail-closed does not bind raw input when lookup throws", async function () {
  resetState();
  accountLookupMode = "throw";
  seedRow({
    id: "act-raw",
    account_cust_num: RAW_UNRESOLVED,
    body: "should not leak",
    follow_up_at: "2026-11-01T12:00:00.000Z",
  });
  const rows = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: RAW_UNRESOLVED,
    limit: 10,
    scope: BOOK_SCOPE,
  });
  assert.equal(rows.length, 0);
  assert.equal(sqlBoundRawKey(RAW_UNRESOLVED), false);
  assert.equal(queriedActivities(), false);
});

test("lastActivityAtByOpportunityIds drops out-of-book opportunity ids", async function () {
  resetState();
  seedRow({
    id: "act-in",
    account_cust_num: CUST_NUM,
    opportunity_id: IN_BOOK_OPP,
    created_at: "2026-11-02T12:00:00.000Z",
  });
  seedRow({
    id: "act-out",
    account_cust_num: OTHER_CUST_NUM,
    opportunity_id: OUT_BOOK_OPP,
    created_at: "2026-11-03T12:00:00.000Z",
  });
  const scoped = await mvp.lastActivityAtByOpportunityIds({
    tenantId: TENANT_A,
    opportunityIds: [IN_BOOK_OPP, OUT_BOOK_OPP],
    scope: BOOK_SCOPE,
  });
  assert.equal(scoped[IN_BOOK_OPP], "2026-11-02T12:00:00.000Z");
  assert.equal(scoped[OUT_BOOK_OPP], undefined);
  assert.equal(Object.keys(scoped).indexOf(OUT_BOOK_OPP) < 0, true);

  const master = await mvp.lastActivityAtByOpportunityIds({
    tenantId: TENANT_A,
    opportunityIds: [IN_BOOK_OPP, OUT_BOOK_OPP],
    scope: MASTER_SCOPE,
  });
  assert.equal(master[IN_BOOK_OPP], "2026-11-02T12:00:00.000Z");
  assert.equal(master[OUT_BOOK_OPP], "2026-11-03T12:00:00.000Z");
});

test("lastActivityAtByOpportunityIds without scope is a typed 400 and does not query", async function () {
  resetState();
  seedRow({
    id: "act-in",
    account_cust_num: CUST_NUM,
    opportunity_id: IN_BOOK_OPP,
    created_at: "2026-11-02T12:00:00.000Z",
  });
  await assert.rejects(
    function () {
      return mvp.lastActivityAtByOpportunityIds({
        tenantId: TENANT_A,
        opportunityIds: [IN_BOOK_OPP],
        scope: null as unknown as CrmBookScope,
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
  assert.equal(queriedActivities(), false);
});

test("listCrmFollowUps SQL book filter before LIMIT does not starve in-book rows", async function () {
  resetState();
  for (let i = 0; i < 201; i++) {
    seedRow({
      id: "out-" + i,
      account_cust_num: OTHER_CUST_NUM,
      body: "out-of-book " + i,
      follow_up_at:
        "2026-01-01T" +
        String(Math.floor(i / 60)).padStart(2, "0") +
        ":" +
        String(i % 60).padStart(2, "0") +
        ":00.000Z",
      created_at: "2026-01-01T00:00:00.000Z",
    });
  }
  seedRow({
    id: "in-book",
    account_cust_num: CUST_NUM,
    body: IN_BOOK_BODY,
    follow_up_at: "2026-11-19T12:00:00.000Z",
    created_at: "2026-11-19T12:00:00.000Z",
  });
  const rows = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    dueOnly: true,
    due: "all",
    asOf: "2026-11-19",
    limit: 200,
    scope: BOOK_SCOPE,
  });
  assert.equal(
    rows.some(function (row) {
      return row.body === IN_BOOK_BODY;
    }),
    true
  );
  assert.equal(
    rows.some(function (row) {
      return String(row.body || "").indexOf("out-of-book") >= 0;
    }),
    false
  );
  const listCall = sqlCalls.find(function (call) {
    return /FROM public\.crm_activities/i.test(call.text) && /LIMIT/i.test(call.text);
  });
  assert.equal(!!listCall, true);
  if (listCall) {
    assert.match(listCall.text, /TRIM\(account_cust_num::text\) = \$/);
    assert.equal(listCall.params.indexOf(CUST_NUM) >= 0, true);
  }
});
