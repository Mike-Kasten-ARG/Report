import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "./accountsRoutes";
import { nteTenantMatchers } from "./accountsModel";

type SqlCall = { text: string; params: unknown[] };
const sqlCalls: SqlCall[] = [];

function schemaRows(tableName: string): Record<string, unknown>[] {
  const cols: Record<string, string[]> = {
    crm_opportunities: ["id", "tenant_id", "nte_customer_id", "name", "stage"],
    crm_quotes: ["id", "tenant_id", "opportunity_id", "nte_customer_id", "quote_number", "name"],
    nte_customer: ["id", "name", "tenant_id"],
  };
  const names = cols[tableName] || [];
  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < names.length; i++) {
    rows.push({ column_name: names[i], data_type: "text", column_default: "" });
  }
  return rows;
}

function createMockSql() {
  async function query(text: string, params: unknown[] = []) {
    sqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) return schemaRows(String(params[0] || ""));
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

function limitSelect(table: string): SqlCall | undefined {
  for (let i = 0; i < sqlCalls.length; i++) {
    const call = sqlCalls[i];
    if (
      new RegExp("FROM public\\." + table, "i").test(call.text) &&
      /LIMIT \$/i.test(call.text) &&
      !/information_schema/i.test(call.text)
    ) {
      return call;
    }
  }
  return undefined;
}

function assertLimitIsNumber(call: SqlCall | undefined, limit: number, matchers: string[]) {
  assert.ok(call, "list must issue a LIMIT SELECT");
  const last = call.params[call.params.length - 1];
  assert.equal(last, limit);
  assert.equal(typeof last, "number");
  const anyMatch = call.text.match(/ANY\(\$(\d+)::text\[\]\)/);
  assert.ok(anyMatch, "join must bind ANY($n::text[])");
  const anySlot = Number(anyMatch[1]);
  assert.deepEqual(call.params[anySlot - 1], matchers);
  const limitMatch = call.text.match(/LIMIT \$(\d+)\s*$/m);
  assert.ok(limitMatch, "LIMIT must use a numbered placeholder");
  assert.equal(Number(limitMatch[1]), call.params.length);
  assert.notEqual(anySlot, call.params.length);
}

test("listCrmOpportunities and listCrmQuotes bind LIMIT as a number after matchers", async function () {
  const { listCrmOpportunities, listCrmQuotes } = await import("./opportunities");
  const matchers = nteTenantMatchers(CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG);
  const opportunityId = "11111111-2222-4333-8444-555555555555";

  sqlCalls.length = 0;
  await listCrmOpportunities({
    tenantId: CRM_YB_TENANT_ID,
    companyTag: CRM_YB_COMPANY_TAG,
    limit: 25,
  });
  assertLimitIsNumber(limitSelect("crm_opportunities"), 25, matchers);

  sqlCalls.length = 0;
  await listCrmQuotes({
    tenantId: CRM_YB_TENANT_ID,
    companyTag: CRM_YB_COMPANY_TAG,
    opportunityId: opportunityId,
    limit: 80,
  });
  assertLimitIsNumber(limitSelect("crm_quotes"), 80, matchers);
});
