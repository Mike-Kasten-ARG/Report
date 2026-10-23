import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";
import { listWarehouseQuotes } from "./quoteTruth";

const crmSqlCalls: string[] = [];

mock.module(new URL("./db.ts", import.meta.url).href, {
  getCrmSql: function () {
    crmSqlCalls.push("getCrmSql");
    throw new Error("getCrmSql should not run when tenantId is empty");
  },
});

test("listWarehouseQuotes({ tenantId: '' }) runs zero CRM queries", async function () {
  crmSqlCalls.length = 0;
  await assert.rejects(function () {
    return listWarehouseQuotes({ tenantId: "" });
  }, /Pick one tenant/);
  assert.deepEqual(crmSqlCalls, []);
});
