import assert from "node:assert/strict";
import { test } from "node:test";
import { TenantAuthError } from "./auth/sessionTenant";
import { SalesmanScopeUnavailableError } from "./auth/userSalesmanScope";
import {
  OPEN_ORDERS_FAILED,
  mergeTenantFilterCatalogs,
  presentFilterCatalog,
  splitTenantQualifiedFilter,
  stampImpliedFilterTenant,
  taggedFilterCaption,
  tenantScopeFailedResponse,
} from "./openOrderCombinedFilters";
import { parseOpenOrderQuery } from "./openOrderQuery";

test("splitTenantQualifiedFilter keeps bare codes and splits tag:code / tag|code", function () {
  assert.deepEqual(splitTenantQualifiedFilter(null), { value: null, tenant: "" });
  assert.deepEqual(splitTenantQualifiedFilter("all"), { value: null, tenant: "" });
  assert.deepEqual(splitTenantQualifiedFilter("DG"), { value: "DG", tenant: "" });
  assert.deepEqual(splitTenantQualifiedFilter("cpg:DG"), { value: "DG", tenant: "cpg" });
  assert.deepEqual(splitTenantQualifiedFilter("bf:DG"), { value: "DG", tenant: "bf" });
  assert.deepEqual(splitTenantQualifiedFilter("cpg|0001677"), { value: "0001677", tenant: "cpg" });
  assert.deepEqual(splitTenantQualifiedFilter("cpg:Acme: Inc"), { value: "Acme: Inc", tenant: "cpg" });
});

test("taggedFilterCaption prefixes combined filters and leaves single-tenant bare", function () {
  assert.equal(taggedFilterCaption("Writer", "DG", "bf"), "Writer: BF · DG");
  assert.equal(taggedFilterCaption("Writer", "DG", ""), "Writer: DG");
  assert.equal(taggedFilterCaption("Writer", null, "bf"), null);
});

test("stampImpliedFilterTenant adds tenant= when exactly one tag:code filter is present", function () {
  assert.deepEqual(stampImpliedFilterTenant({ dash: "orders", writer: "bf:DG", tenant: "all" }), {
    dash: "orders",
    writer: "bf:DG",
    tenant: "bf",
  });
  assert.deepEqual(stampImpliedFilterTenant({ dash: "orders", writer: "DG" }), {
    dash: "orders",
    writer: "DG",
  });
  assert.deepEqual(
    stampImpliedFilterTenant({ dash: "orders", writer: "bf:DG", tenant: "cpg" }),
    { dash: "orders", writer: "bf:DG", tenant: "cpg" }
  );
  assert.deepEqual(
    stampImpliedFilterTenant({ writer: "bf:DG", customer: "cpg:Shared Co" }),
    { writer: "bf:DG", customer: "cpg:Shared Co" }
  );
});

test("parseOpenOrderQuery splits combined writer/customer/branch/warehouse without changing bare single-tenant values", function () {
  const combined = parseOpenOrderQuery(
    new Request("http://local.test/api/open-orders?writer=cpg:DG&customer=bf:Shared Co&warehouse=cpg:WH-A&branch=bf:DAL&shpvia=cpg:UPS")
  );
  assert.equal(combined.writer, "DG");
  assert.equal(combined.writerTenant, "cpg");
  assert.equal(combined.customer, "Shared Co");
  assert.equal(combined.customerTenant, "bf");
  assert.equal(combined.warehouse, "WH-A");
  assert.equal(combined.warehouseTenant, "cpg");
  assert.equal(combined.branch, "DAL");
  assert.equal(combined.branchTenant, "bf");
  assert.equal(combined.shpvia, "UPS");
  assert.equal(combined.shpviaTenant, "cpg");

  const single = parseOpenOrderQuery(
    new Request("http://local.test/api/open-orders?writer=DG&customer=Shared Co&warehouse=WH-A&branch=DAL")
  );
  assert.equal(single.writer, "DG");
  assert.equal(single.writerTenant, "");
  assert.equal(single.customer, "Shared Co");
  assert.equal(single.customerTenant, "");
  assert.equal(single.warehouse, "WH-A");
  assert.equal(single.warehouseTenant, "");
  assert.equal(single.branch, "DAL");
  assert.equal(single.branchTenant, "");

  const sku = parseOpenOrderQuery(new Request("http://local.test/api/open-orders?product=cpg:BX122"));
  assert.equal(sku.product, "BX122");
  assert.equal(sku.productTenant, "cpg");
});

test("presentFilterCatalog stays string[] in single mode and tenant-qualifies combined lists", function () {
  const rows = [
    { tenant_tag: "cpg", label: "DG" },
    { tenant_tag: "bf", label: "DG" },
    { tenant_tag: "cpg", label: "WH-A" },
  ];
  assert.deepEqual(presentFilterCatalog(rows, false), ["DG", "DG", "WH-A"]);
  const combined = presentFilterCatalog(rows, true);
  assert.deepEqual(combined, [
    { value: "bf:DG", label: "BF · DG", tenant: "bf" },
    { value: "cpg:DG", label: "CPG · DG", tenant: "cpg" },
    { value: "cpg:WH-A", label: "CPG · WH-A", tenant: "cpg" },
  ]);
});

test("mergeTenantFilterCatalogs keeps the same code in two tenants", function () {
  const merged = mergeTenantFilterCatalogs([
    { tag: "cpg", items: ["DG", "WH-A"] },
    { tag: "bf", items: ["DG"] },
  ]);
  const values = merged.map(function (row) {
    return row.value;
  }).sort();
  assert.deepEqual(values, ["bf:DG", "cpg:DG", "cpg:WH-A"]);
  const dg = merged.filter(function (row) {
    return row.value.endsWith(":DG");
  });
  assert.equal(dg.length, 2);
  assert.equal(dg[0].label.indexOf(" · DG") >= 0, true);
});

test("scope failures map to converted #400 statuses and generic 500 does not leak e.message", async function () {
  const auth = tenantScopeFailedResponse(new TenantAuthError(403, "Forbidden"), OPEN_ORDERS_FAILED);
  assert.equal(auth.status, 403);
  assert.deepEqual(await auth.json(), { error: "Forbidden" });

  const salesman = tenantScopeFailedResponse(new SalesmanScopeUnavailableError("scope_table"), OPEN_ORDERS_FAILED);
  assert.equal(salesman.status, 403);
  assert.deepEqual(await salesman.json(), { error: "Forbidden" });

  const leak = "secret leak CPG-44-internal";
  const generic = tenantScopeFailedResponse(new Error(leak), OPEN_ORDERS_FAILED);
  assert.equal(generic.status, 500);
  const body = await generic.json();
  assert.equal(body.error, OPEN_ORDERS_FAILED);
  assert.equal(JSON.stringify(body).indexOf(leak) < 0, true);
});
