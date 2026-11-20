import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { before, test } from "node:test";
import { mock } from "node:test";
import { fileURLToPath } from "node:url";
import type { CrmBookScope } from "../auth/crmRoles";
import { isClientError } from "../http/clientError";

const TENANT_A = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const CUST_NUM = "1001";
const BOOK_SCOPE: CrmBookScope = {
  role: "salesperson",
  salesmanKeys: ["H"],
  customerNums: [CUST_NUM],
};

type SqlCall = { text: string; params: unknown[] };
const sqlCalls: SqlCall[] = [];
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

function followUpRow() {
  return {
    id: "act-1",
    tenant_id: TENANT_A,
    account_cust_num: CUST_NUM,
    opportunity_id: null,
    type: "call",
    body: "ping",
    follow_up_at: "2026-11-19T12:00:00.000Z",
    created_by: "mike",
    created_at: "2026-11-19T12:00:00.000Z",
  };
}

function createMockSql() {
  async function query(text: string, params: unknown[] = []) {
    sqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) {
      if (/table_name = 'crm_opportunities'/i.test(text)) return [];
      return activityColumns();
    }
    if (/FROM public\.crm_activities/i.test(text)) return [followUpRow()];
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

mock.module(new URL("./accounts.ts", import.meta.url).href, {
  namedExports: {
    getCrmAccount: async function (opts: unknown) {
      accountLookups.push(opts);
      return {
        nteCustomerId: "15f130a1-65a2-45c3-8368-7c6f2acca868",
        name: "Acme",
        accountNumber: CUST_NUM,
        informCustomerId: CUST_NUM,
        status: "Active",
        phone: "",
        email: "",
        creditHold: false,
      };
    },
    getCrmAccountByIdOrCustNum: async function (opts: unknown) {
      accountLookups.push(opts);
      return {
        nteCustomerId: "15f130a1-65a2-45c3-8368-7c6f2acca868",
        name: "Acme",
        accountNumber: CUST_NUM,
        informCustomerId: CUST_NUM,
        status: "Active",
        phone: "",
        email: "",
        creditHold: false,
      };
    },
  },
});

let mvp: typeof import("./activitiesMvp.ts");

before(async function () {
  mvp = await import("./activitiesMvp.ts");
});

function missingScope(): CrmBookScope {
  return null as unknown as CrmBookScope;
}

test("withExpandedAccountKeys skips getCrmAccount when scope is missing", async function () {
  accountLookups.length = 0;
  sqlCalls.length = 0;
  const rows = await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: CUST_NUM,
    limit: 10,
    scope: missingScope(),
  });
  assert.equal(Array.isArray(rows), true);
  assert.equal(rows.length, 0);
  assert.equal(accountLookups.length, 0);
  assert.equal(
    sqlCalls.some(function (call) {
      return /FROM public\.crm_activities/i.test(call.text);
    }),
    false
  );
});

test("requireCrmFollowUpAccount denies a missing scope as 400 scope is required", async function () {
  accountLookups.length = 0;
  await assert.rejects(
    function () {
      return mvp.requireCrmFollowUpAccount({
        tenantId: TENANT_A,
        accountCustNum: CUST_NUM,
        scope: missingScope(),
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
  assert.equal(accountLookups.length, 0);
});

test("stampTodaySalespersonLabels source fails closed with if (!scope) return opts.items", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "activitiesMvp.ts"), "utf8");
  const stamp = src.slice(src.indexOf("export async function stampTodaySalespersonLabels"));
  assert.match(stamp, /if \(!scope\) return opts\.items/);
});

test("stampTodaySalespersonLabels returns items unenriched when scope is missing", async function () {
  accountLookups.length = 0;
  const items = [
    {
      id: "act-1",
      tenantId: TENANT_A,
      accountCustNum: CUST_NUM,
      accountId: CUST_NUM,
      nteCustomerId: CUST_NUM,
      account_id: CUST_NUM,
      opportunityId: "",
      type: "call" as const,
      body: "ping",
      followUpAt: "2026-11-19T12:00:00.000Z",
      follow_up_at: "2026-11-19T12:00:00.000Z",
      date: "2026-11-19",
      createdBy: "mike",
      createdAt: "2026-11-19T12:00:00.000Z",
      href: "/crm/today",
      kind: "call" as const,
      label: "Call",
      due: "today" as const,
    },
  ];
  const labeled = await mvp.stampTodaySalespersonLabels({
    tenantId: TENANT_A,
    items: items,
    scope: missingScope(),
  });
  assert.equal(labeled.length, 1);
  assert.equal(labeled[0].body, "ping");
  assert.equal(accountLookups.length, 0);
});

test("listCrmTodayFollowUps denies a missing scope as 400 scope is required", async function () {
  accountLookups.length = 0;
  sqlCalls.length = 0;
  await assert.rejects(
    function () {
      return mvp.listCrmTodayFollowUps({
        tenantId: TENANT_A,
        asOf: "2026-11-19",
        due: "all",
        limit: 10,
        scope: missingScope(),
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
  assert.equal(accountLookups.length, 0);
  assert.equal(sqlCalls.length, 0);
});

test("listCrmFollowUps still looks up the account when a real scope is passed", async function () {
  accountLookups.length = 0;
  sqlCalls.length = 0;
  await mvp.listCrmFollowUps({
    tenantId: TENANT_A,
    accountCustNum: CUST_NUM,
    limit: 10,
    scope: BOOK_SCOPE,
  });
  assert.equal(accountLookups.length >= 1, true);
});
