/**
 * Combined Ask next-step links must carry every restricted pair, not the
 * leftover JWT / sidebar code from the active tenant (BF 18).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { askSalesmanParam, type AskContext } from "./askTools";
import { dashHref } from "./dashHref";
import { buildTenantScope } from "./tenant-scope";

const CPG = { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "CPG" };
const BF = { id: "22222222-2222-2222-2222-222222222222", tag: "bf", name: "BF" };

function ctx(partial: Partial<AskContext> & { tenantScope: AskContext["tenantScope"] }): AskContext {
  return {
    request: new Request("http://local.test/api/ask"),
    companyTag: null,
    year: "2026",
    month: "9",
    salesman: "18",
    branch: "all",
    ...partial,
  };
}

test("combined restricted Ask salesman param is bf:18,cpg:44 not leftover 18", function () {
  const scope = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["44"], bf: ["18"] },
  });
  const param = askSalesmanParam(
    ctx({
      tenantScope: scope,
      salesman: "18",
      salesmanScope: { mode: "forced", userType: "salesman", assignedCodes: ["18"] },
    })
  );
  assert.equal(param, "bf:18,cpg:44");
  const href = dashHref("/invoice-dash/overview", { year: "2026", month: "9", salesman: param });
  assert.equal(href.indexOf("salesman=18") < 0 || href.indexOf("cpg") >= 0, true);
  assert.equal(/salesman=.*18/.test(href) && /salesman=.*44/.test(href), true, href);
});

test("combined mixed Ask salesman param stays omitted so CPG lock cannot zero BF", function () {
  const scope = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["14"], bf: null },
  });
  const param = askSalesmanParam(
    ctx({
      tenantScope: scope,
      salesman: "14",
    })
  );
  assert.equal(param, undefined);
});
