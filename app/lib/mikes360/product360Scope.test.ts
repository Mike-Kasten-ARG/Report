import assert from "node:assert/strict";
import { test } from "node:test";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";
import {
  PRODUCT_360_TENANT_MISMATCH,
  resolveProduct360TenantQuery,
} from "./product360Scope";

const BF_CPG = { tenantTags: ["bf", "cpg"] };
const YB = { tenantTags: ["yb"] };

test("Combined scope keeps an untagged SKU inside tenantTags and does not pick one tenant", function () {
  const q = resolveProduct360TenantQuery({
    companyTag: null,
    tenantScope: BF_CPG,
    product: "BFGOOD",
  });
  assert.deepEqual(q.tenantTags, ["bf", "cpg"]);
  assert.equal(q.companyTag, null);
  assert.equal(q.product, "BFGOOD");
  assert.equal(q.mismatch, false);
});

test("Combined + separate productTenant yb is a mismatch, never yb", function () {
  const q = resolveProduct360TenantQuery({
    companyTag: null,
    tenantScope: BF_CPG,
    product: "YBONLY",
    productTenant: "yb",
  });
  assert.deepEqual(q.tenantTags, [PRODUCT_360_TENANT_MISMATCH]);
  assert.equal(q.mismatch, true);
  assert.equal(q.tenantTags.indexOf("yb"), -1);
});

test("out-of-scope tag yb:SKU is a mismatch sentinel, never yb", function () {
  const q = resolveProduct360TenantQuery({
    companyTag: null,
    tenantScope: BF_CPG,
    product: "yb:YBONLY",
  });
  assert.deepEqual(q.tenantTags, [PRODUCT_360_TENANT_MISMATCH]);
  assert.equal(q.companyTag, null);
  assert.equal(q.product, "YBONLY");
  assert.equal(q.mismatch, true);
  assert.equal(q.tenantTags.indexOf("yb"), -1);
});

test("in-scope tag:SKU narrows Combined to that tenant", function () {
  const q = resolveProduct360TenantQuery({
    companyTag: null,
    tenantScope: BF_CPG,
    product: "BF:BFGOOD",
  });
  assert.deepEqual(q.tenantTags, ["bf"]);
  assert.equal(q.companyTag, "bf");
  assert.equal(q.mismatch, false);
});

test("selected tenant never widens to other memberships", function () {
  const q = resolveProduct360TenantQuery({
    companyTag: "yb",
    tenantScope: { tenantTags: ["bf", "cpg", "yb"] },
    product: "BX122",
  });
  assert.deepEqual(q.tenantTags, ["yb"]);
  assert.equal(q.companyTag, "yb");
});

test("companyTag all with a Combined scope stays on the scope tags", function () {
  const q = resolveProduct360TenantQuery({
    companyTag: "all",
    tenantScope: BF_CPG,
    product: "BFGOOD",
  });
  assert.deepEqual(q.tenantTags, ["bf", "cpg"]);
  assert.equal(q.companyTag, null);
});

test("single-tenant with no scope still locks to that tag", function () {
  const q = resolveProduct360TenantQuery({
    companyTag: "yb",
    product: "BX122",
  });
  assert.deepEqual(q.tenantTags, ["yb"]);
  assert.equal(q.companyTag, "yb");
  assert.equal(q.product, "BX122");
});

test("single-tenant rejects a foreign tag:SKU", function () {
  const q = resolveProduct360TenantQuery({
    companyTag: "yb",
    tenantScope: YB,
    product: "bf:BFGOOD",
  });
  assert.deepEqual(q.tenantTags, [PRODUCT_360_TENANT_MISMATCH]);
  assert.equal(q.mismatch, true);
});

test("no companyTag and no scope tags is Pick one tenant", function () {
  assert.throws(
    function () {
      resolveProduct360TenantQuery({ companyTag: null, product: "BX122" });
    },
    function (err: unknown) {
      assert.equal(err && typeof err === "object" && "message" in err ? String(err.message) : "", PICK_ONE_TENANT);
      return true;
    }
  );
});
