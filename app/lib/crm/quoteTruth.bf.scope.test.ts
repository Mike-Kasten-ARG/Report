import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nteTenantMatchers, requireNteTenantMatchers } from "./accountsModel";
import { CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "./accountsRoutes";
import { customerJoinSql } from "./quoteTruth";
import { warehouseOwnerWhere } from "./quoteOwnerSql";
import { loadDashQuoteOrderPanel } from "./dashQuoteOrder";
import { emptyWarehouseQuoteSummary } from "./quoteConversion";
import { summarizeQuotesForOwner } from "./quoteOwnerKpis";

const BF_ID = "22222222-2222-2222-2222-222222222222";
const BF_TAG = "bf";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("single-tenant BF nte matchers are BF uuid + tag and never YB", function () {
  const matchers = requireNteTenantMatchers(BF_ID, BF_TAG);
  assert.deepEqual(matchers, [BF_ID, BF_TAG]);
  assert.equal(matchers.indexOf(CRM_YB_TENANT_ID), -1);
  assert.equal(matchers.indexOf(CRM_YB_COMPANY_TAG), -1);
  assert.doesNotThrow(function () {
    requireNteTenantMatchers(BF_ID, BF_TAG);
  });
  assert.deepEqual(nteTenantMatchers(""), []);
});

test("BF quote customer join and KPI owner filter work without throwing and stay on BF", function () {
  const matchers = requireNteTenantMatchers(BF_ID, BF_TAG);
  const joinParams: unknown[] = [];
  const sql = customerJoinSql(
    {
      id: "id",
      name: "name",
      accountNumber: "account_number",
      informCustomerId: "cust_num",
      tenantId: "tenant_id",
    },
    matchers,
    joinParams
  );
  assert.match(sql, /"tenant_id"/);
  assert.deepEqual(joinParams, [BF_ID, BF_TAG]);
  assert.equal(joinParams.indexOf(CRM_YB_TENANT_ID), -1);
  assert.equal(joinParams.indexOf(CRM_YB_COMPANY_TAG), -1);

  const missingTenantParams: unknown[] = [];
  const missingTenantSql = customerJoinSql(
    {
      id: "id",
      name: "name",
      accountNumber: "account_number",
      informCustomerId: "cust_num",
      tenantId: null,
    },
    matchers,
    missingTenantParams
  );
  assert.equal(missingTenantSql, "");
  assert.deepEqual(missingTenantParams, []);
  assert.doesNotMatch(missingTenantSql, /nte_customer/);

  const ownerParams: unknown[] = [];
  const ownerSql = warehouseOwnerWhere("H", ["bf-1001", "bf-1002"], ownerParams);
  assert.notEqual(ownerSql, "TRUE");
  assert.match(ownerSql, /h\.slsman/);
  assert.match(ownerSql, /h\.cust_num/);
  assert.ok(ownerParams.length >= 1);

  const bfBook = [
    { status: "converted", converted: true, custNum: "bf-1001", salesman: "H", amount: 200 },
    { status: "open", converted: false, custNum: "bf-1001", salesman: "H", amount: 50 },
    { status: "converted", converted: true, custNum: "bf-2000", salesman: "Sb", amount: 999 },
  ];
  const kpis = summarizeQuotesForOwner({
    quotes: bfBook,
    owner: "H",
    assignedNums: ["bf-1001", "bf-1002"],
  });
  assert.equal(kpis.total, 2);
  assert.equal(kpis.converted, 1);
  assert.equal(kpis.conversion.convertedCount, 1);
  const companyWide = summarizeQuotesForOwner({ quotes: bfBook, owner: "" });
  assert.equal(companyWide.total, 3);
  assert.notEqual(kpis.total, companyWide.total);
});

test("dash KPI owner filter on a BF session forwards tenant + tag and does not throw", async function () {
  const seen: Array<{ tenantId?: string; companyTag?: string | null; owner?: string | null }> = [];
  const panel = await loadDashQuoteOrderPanel({
    tenantId: BF_ID,
    companyTag: BF_TAG,
    scope: { role: "master", salesmanKeys: null, customerNums: null },
    owner: "H",
    lookupOwnerScope: async function () {
      return {
        scope: { role: "master", salesmanKeys: null, customerNums: ["bf-1001"] },
        assignedNums: ["bf-1001"],
      };
    },
    summarize: async function (opts) {
      seen.push({ tenantId: opts.tenantId, companyTag: opts.companyTag, owner: opts.owner });
      assert.deepEqual(requireNteTenantMatchers(opts.tenantId, opts.companyTag), [BF_ID, BF_TAG]);
      return emptyWarehouseQuoteSummary();
    },
  });
  assert.equal(panel.ready, true);
  assert.equal(panel.error, "");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].tenantId, BF_ID);
  assert.equal(seen[0].companyTag, BF_TAG);
  assert.equal(seen[0].owner, "H");
});

test("quoteTruth production callers pass a gated session tenant, not null or empty", function () {
  const files = [
    "app/api/crm/quotes/route.ts",
    "app/api/crm/quotes/[id]/route.ts",
    "app/api/crm/orders/[id]/route.ts",
    "app/crm/quotes/[id]/page.tsx",
    "app/crm/orders/[id]/page.tsx",
    "app/crm/opportunities/dash/page.tsx",
    "app/lib/crm/loadHomepage.ts",
    "app/lib/crm/dashQuoteOrder.ts",
    "app/lib/crm/askTools.ts",
    "app/lib/crm/meetingPrepLoad.ts",
    "app/lib/predictive/crm.ts",
    "app/lib/crm/opportunities.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = read(files[i]);
    assert.doesNotMatch(src, /listWarehouseQuotes\(\s*\{[^}]*tenantId:\s*(""|''|null)/);
    assert.doesNotMatch(src, /summarizeWarehouseQuotes\(\s*\{[^}]*tenantId:\s*(""|''|null)/);
    assert.doesNotMatch(src, /getWarehouseQuote\(\s*\{[^}]*tenantId:\s*(""|''|null)/);
    assert.doesNotMatch(src, /getBookedSalesOrder\(\s*\{[^}]*tenantId:\s*(""|''|null)/);
    assert.doesNotMatch(src, /getCrmQuote\(\s*\{[^}]*tenantId:\s*(""|''|null)/);
    assert.doesNotMatch(src, /customerJoinSql\([^,]+,\s*\[\s*\]/);
  }
  const apiList = read("app/api/crm/quotes/route.ts");
  assert.match(apiList, /tenantId:\s*gated\.tenantId/);
  assert.match(apiList, /companyTag:\s*gated\.companyTag/);
  const apiDetail = read("app/api/crm/quotes/[id]/route.ts");
  assert.match(apiDetail, /tenantId:\s*gated\.tenantId/);
  assert.match(apiDetail, /companyTag:\s*gated\.companyTag/);
  const apiOrder = read("app/api/crm/orders/[id]/route.ts");
  assert.match(apiOrder, /tenantId:\s*gated\.tenantId/);
  const dash = read("app/crm/opportunities/dash/page.tsx");
  assert.match(dash, /tenantId:\s*ctx\.tenantId/);
  assert.match(dash, /companyTag:\s*ctx\.companyTag/);
  const quotePage = read("app/crm/quotes/[id]/page.tsx");
  assert.match(quotePage, /resolveCrmPageContext/);
  assert.match(quotePage, /ctx\.tenantId/);
  const home = read("app/lib/crm/loadHomepage.ts");
  assert.match(home, /crmAccountsTenantId/);
  assert.match(home, /companyTag/);
  assert.doesNotMatch(home, /from ["']\.\.\/\.\.\/\.\.\/auth["']/);
  const homePage = read("app/crm/page.tsx");
  assert.match(homePage, /companyTag:\s*ctx\.companyTag/);
  const ask = read("app/lib/crm/askTools.ts");
  assert.match(ask, /requireTenant\(ctx\)/);
  assert.match(ask, /tenantId:\s*gated\.tenantId/);
  const createWrite = read("app/lib/crm/opportunities.ts");
  assert.match(createWrite, /getCrmQuote\(\{[\s\S]*?companyTag:\s*opts\.companyTag/);
  const createApi = read("app/api/crm/quotes/route.ts");
  assert.match(createApi, /createCrmQuote\(\{[\s\S]*?companyTag:\s*gated\.companyTag/);
  const updateApi = read("app/api/crm/quotes/[id]/route.ts");
  assert.match(updateApi, /updateCrmQuote\(\{[\s\S]*?companyTag:\s*gated\.companyTag/);
});
