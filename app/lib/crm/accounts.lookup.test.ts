import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isClientError } from "../http/clientError";
import type { CrmBookScope } from "../auth/crmRoles";

const TENANT_A = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const ACCOUNT_UUID = "15f130a1-65a2-45c3-8368-7c6f2acca868";
const CUST_NUM = "1001";
const BOOK_SCOPE: CrmBookScope = {
  role: "salesperson",
  salesmanKeys: ["H"],
  customerNums: [CUST_NUM],
};

type SqlCall = { text: string; params: unknown[] };
const sqlCalls: SqlCall[] = [];
const columnNames = [
  "id",
  "name",
  "account_number",
  "inform_customer_id",
  "tenant_id",
  "status",
  "phone",
  "email",
  "credit_hold",
  "slmn_name_full",
];

function accountColumns(): Record<string, unknown>[] {
  return columnNames.map(function (name) {
    return { column_name: name };
  });
}

function compactSql(text: string): string {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function createMockSql() {
  async function query(text: string, params: unknown[] = []) {
    sqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) return accountColumns();
    if (/FROM public\.nte_customer/i.test(text) && /WHERE/i.test(text)) {
      if (/\bFALSE\b/.test(text)) return [];
      return [
        {
          nte_customer_id: ACCOUNT_UUID,
          name: "Acme",
          account_number: CUST_NUM,
          inform_customer_id: CUST_NUM,
          status: "Active",
          phone: "",
          email: "",
          credit_hold: false,
        },
      ];
    }
    return [];
  }
  const sql = function (text: string, params?: unknown[]) {
    return query(text, params || []);
  };
  (sql as { query: typeof query }).query = query;
  return sql;
}

mock.module(new URL("./accountsSql.ts", import.meta.url).href, {
  namedExports: {
    getCrmAccountsSql: function () {
      return createMockSql();
    },
  },
});

let accounts: typeof import("./accounts.ts");

before(async function () {
  accounts = await import("./accounts.ts");
});

function lookupSelect(): SqlCall {
  for (let i = 0; i < sqlCalls.length; i++) {
    const text = sqlCalls[i].text;
    if (/information_schema/i.test(text)) continue;
    if (/FROM public\.nte_customer/i.test(text) && /WHERE/i.test(text)) return sqlCalls[i];
  }
  throw new Error("missing nte_customer lookup SELECT");
}

function keyPlaceholder(params: unknown[]): string {
  const idx = params.indexOf(CUST_NUM);
  assert.equal(idx >= 0, true);
  return "$" + (idx + 1);
}

test("getCrmAccountByIdOrCustNum ANDs parenthesized id/cust_num OR with tenant and book filters", async function () {
  accounts.resetCrmAccountColumnsForTests();
  sqlCalls.length = 0;
  const row = await accounts.getCrmAccountByIdOrCustNum({
    tenantId: TENANT_A,
    companyTag: "yb",
    accountKey: CUST_NUM,
    scope: BOOK_SCOPE,
  });
  assert.ok(row);
  assert.equal(row.nteCustomerId, ACCOUNT_UUID);
  const call = lookupSelect();
  const sql = compactSql(call.text);
  const key = keyPlaceholder(call.params).replace("$", "\\$");
  assert.match(
    sql,
    new RegExp(
      "\\(id::text = " + key + " OR account_number::text = " + key + " OR inform_customer_id::text = " + key + "\\)"
    )
  );
  assert.match(sql, /\) AND TRIM\(tenant_id::text\) IN \(/);
  assert.match(sql, /unnest\(string_to_array\(\$\d+::text, chr\(31\)\)\)/);
  assert.match(sql, /AND \(LOWER\(TRIM\(COALESCE\(inform_customer_id::text/);
  assert.equal(call.params.indexOf(TENANT_A) >= 0, true);
  assert.equal(call.params.indexOf("yb") >= 0, true);
  assert.equal(call.params.length >= 4, true);
  assert.equal(call.params[call.params.length - 1], CUST_NUM);
});

test("account key bind uses the next param index when a tenant matcher is pushed first", async function () {
  accounts.resetCrmAccountColumnsForTests();
  sqlCalls.length = 0;
  const row = await accounts.getCrmAccountByIdOrCustNum({
    tenantId: TENANT_A,
    companyTag: "yb",
    accountKey: CUST_NUM,
    scope: BOOK_SCOPE,
  });
  assert.ok(row);
  assert.equal(row.nteCustomerId, ACCOUNT_UUID);
  const call = lookupSelect();
  const sql = compactSql(call.text);
  assert.equal(call.params[0], TENANT_A);
  assert.notEqual(call.params[0], CUST_NUM);
  const keyN = call.params.indexOf(CUST_NUM) + 1;
  assert.equal(keyN > 1, true);
  const key = "\\$" + keyN;
  assert.match(sql, new RegExp("id::text = " + key));
  assert.match(sql, new RegExp("CASE WHEN id::text = " + key + " THEN 0"));
  assert.doesNotMatch(sql, /id::text = \$1/);
});

test("getCrmAccountByIdOrCustNum denies a missing scope before querying nte_customer", async function () {
  accounts.resetCrmAccountColumnsForTests();
  sqlCalls.length = 0;
  await assert.rejects(
    function () {
      return accounts.getCrmAccountByIdOrCustNum({
        tenantId: TENANT_A,
        companyTag: "yb",
        accountKey: CUST_NUM,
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
  assert.equal(
    sqlCalls.some(function (call) {
      return /FROM public\.nte_customer/i.test(call.text) && /WHERE/i.test(call.text);
    }),
    false
  );
});

test("listCrmAccounts denies a missing scope before querying nte_customer", async function () {
  accounts.resetCrmAccountColumnsForTests();
  sqlCalls.length = 0;
  await assert.rejects(
    function () {
      return accounts.listCrmAccounts({
        tenantId: TENANT_A,
        companyTag: "yb",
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
  assert.equal(
    sqlCalls.some(function (call) {
      return /FROM public\.nte_customer/i.test(call.text) && /WHERE/i.test(call.text);
    }),
    false
  );
});

test("getCrmAccount denies a missing scope before querying nte_customer", async function () {
  accounts.resetCrmAccountColumnsForTests();
  sqlCalls.length = 0;
  await assert.rejects(
    function () {
      return accounts.getCrmAccount({
        tenantId: TENANT_A,
        companyTag: "yb",
        nteCustomerId: ACCOUNT_UUID,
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
  assert.equal(
    sqlCalls.some(function (call) {
      return /FROM public\.nte_customer/i.test(call.text) && /WHERE/i.test(call.text);
    }),
    false
  );
});

test("tenantWhere fails closed when nte_customer has no tenant column", async function () {
  accounts.resetCrmAccountColumnsForTests();
  const hadTenant = columnNames.indexOf("tenant_id");
  assert.equal(hadTenant >= 0, true);
  columnNames.splice(hadTenant, 1);
  sqlCalls.length = 0;
  try {
    const row = await accounts.getCrmAccount({
      tenantId: TENANT_A,
      companyTag: "yb",
      nteCustomerId: ACCOUNT_UUID,
      scope: BOOK_SCOPE,
    });
    assert.equal(row, null);
    const call = lookupSelect();
    const sql = compactSql(call.text);
    assert.match(sql, /\bFALSE\b/);
    assert.doesNotMatch(sql, /\bTRUE\b/);
  } finally {
    if (columnNames.indexOf("tenant_id") < 0) columnNames.splice(hadTenant, 0, "tenant_id");
    accounts.resetCrmAccountColumnsForTests();
  }
});

test("accounts production module has no sqlForTests seam", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "accounts.ts"), "utf8");
  const sqlSrc = readFileSync(join(here, "accountsSql.ts"), "utf8");
  assert.doesNotMatch(src, /setCrmAccountsSqlForTests/);
  assert.doesNotMatch(src, /sqlForTests/);
  assert.doesNotMatch(sqlSrc, /setCrmAccountsSqlForTests/);
  assert.doesNotMatch(sqlSrc, /sqlForTests/);
  assert.match(src, /from "\.\/accountsSql"/);
  assert.match(sqlSrc, /export function getCrmAccountsSql/);
});
