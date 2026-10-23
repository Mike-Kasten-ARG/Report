import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";
import { CRM_ASK_TOOLS } from "./askTools";
import { runCrmPredictions } from "../predictive/crm";
import { CRM_YB_TENANT_ID } from "./accountsRoutes";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";

const sqlCalls: string[] = [];

mock.module(new URL("../db.ts", import.meta.url).href, {
  getSql: function () {
    sqlCalls.push("getSql");
    throw new Error("getSql should not run on CRM predict deny");
  },
});

mock.module(new URL("./db.ts", import.meta.url).href, {
  getCrmSql: function () {
    sqlCalls.push("getCrmSql");
    throw new Error("getCrmSql should not run on CRM predict deny");
  },
});

function predictTool() {
  const tool = CRM_ASK_TOOLS.find(function (row) {
    return row.name === "get_crm_predictions";
  });
  assert.ok(tool, "get_crm_predictions tool");
  return tool;
}

test("get_crm_predictions makes zero SQL when combined/empty tenant scope denies", async function () {
  sqlCalls.length = 0;
  const result = await predictTool().run(
    {
      companyTag: null,
      tenantId: CRM_YB_TENANT_ID,
      tenantScope: {
        mode: "combined",
        tenants: [],
        tenantIds: [],
        tenantTags: [],
        salesmanByTenant: {},
        demo: false,
        cacheKey: "empty",
        primary: { id: "", tag: "", name: "" },
      },
      scope: { role: "master", salesmanKeys: null, customerNums: null },
      crmProductAllowed: true,
    },
    {}
  );
  assert.equal(result.ok, false);
  assert.equal(result.error, PICK_ONE_TENANT);
  assert.deepEqual(sqlCalls, []);
});

test("runCrmPredictions makes zero SQL when predict tenants deny", async function () {
  sqlCalls.length = 0;
  const result = await runCrmPredictions({
    request: new Request("https://local.invalid/api/predict?surface=crm"),
    companyTag: null,
    tenantId: "",
    tenantTags: [],
    tenantIds: [],
    year: "all",
    month: "all",
    salesman: "all",
    branch: "all",
    surface: "crm",
  });
  assert.equal(result.predictions.length, 0);
  assert.ok(result.groups.length > 0);
  assert.equal(result.groups[0].skipReason, PICK_ONE_TENANT);
  assert.deepEqual(sqlCalls, []);
});
