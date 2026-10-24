import test, { mock } from "node:test";
import assert from "node:assert/strict";

const LOOKUP_TENANT_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const sqlCalls: { text: string; params: unknown[] }[] = [];

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getCrmSql: function () {
      async function query(text: string, params: unknown[] = []) {
        sqlCalls.push({ text: text, params: params });
        if (/information_schema\.columns/i.test(text)) {
          return [
            { column_name: "id" },
            { column_name: "name" },
            { column_name: "cust_num" },
            { column_name: "account_number" },
          ];
        }
        if (/FROM public\.nte_quotes_h/i.test(text) && /order_num|quote_number|ord_val/i.test(text)) {
          return [
            {
              quote_number: "Q057475",
              id: "Q057475",
              cust_num: "0005502",
              cust_name: "S&E SUPPLIES INC",
              nte_customer_id: "should-not-attach",
              account_name: "S&E SUPPLIES INC",
              all_status: "Q,V",
              converted: false,
              status: "open",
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
    },
  },
});

async function loadQuoteTruth() {
  return import("./quoteTruth");
}

test("listWarehouseQuotes returns [] when nteCustomerId is set and the tenant join is dropped", async function () {
  const { listWarehouseQuotes, resetQuoteTruthCustomerJoinForTests } = await loadQuoteTruth();
  resetQuoteTruthCustomerJoinForTests();
  sqlCalls.length = 0;
  const warnings: string[] = [];
  const origWarn = console.warn;
  console.warn = function (message?: unknown) {
    warnings.push(String(message == null ? "" : message));
  };
  try {
    const result = await listWarehouseQuotes({
      tenantId: LOOKUP_TENANT_ID,
      nteCustomerId: "cust-uuid",
      skipSummary: true,
    });
    assert.deepEqual(result.quotes, []);
    assert.equal(result.truncated, false);
    const listSelects = sqlCalls.filter(function (call) {
      return /FROM public\.nte_quotes_h/i.test(call.text) && /quote_number|ord_val|account_name/i.test(call.text);
    });
    assert.equal(listSelects.length, 0, "must not run the unfiltered quote list when the join is dropped");
    assert.ok(
      warnings.some(function (message) {
        return /\[quoteTruth\] nte_customer has no tenant column; skipping customer join/.test(message);
      })
    );
  } finally {
    console.warn = origWarn;
    resetQuoteTruthCustomerJoinForTests();
  }
});
