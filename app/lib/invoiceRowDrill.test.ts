import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { invoiceRowDrill } from "./combinedChartLabel";
import { buildDrilldownHref } from "./drilldown";
import { shapeFreightEater } from "./invoiceDashFreight";
import { shapeMarginLeakInvoice } from "./invoiceDashMarginLeak";
import { attachTenantFields } from "./scope-sql";
import { buildTenantScope } from "./tenant-scope";

const CPG = { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "CPG" };
const BF = { id: "22222222-2222-2222-2222-222222222222", tag: "bf", name: "BF" };

function combinedScope() {
  return buildTenantScope({ tenants: [CPG, BF], mode: "combined" });
}

function singleScope() {
  return buildTenantScope({ tenants: [CPG], mode: "single" });
}

function freightHref(src: Record<string, unknown>, scope = combinedScope()) {
  const shaped = shapeFreightEater(src);
  assert.ok(shaped);
  const row = attachTenantFields(scope, String(src.tenant_tag || src.tenantTag || ""), shaped);
  return buildDrilldownHref(invoiceRowDrill(row));
}

function leakHref(src: Record<string, unknown>, scope = combinedScope()) {
  const shaped = shapeMarginLeakInvoice(src);
  assert.ok(shaped);
  const row = attachTenantFields(scope, String(src.tenant_tag || src.tenantTag || ""), shaped);
  return buildDrilldownHref(invoiceRowDrill(row));
}

test("combined freight eater row href has top-level tenant=cpg / tenant=bf", function () {
  const cpg = freightHref({
    invoice: "413767",
    tenant_tag: "cpg",
    freight_billed: 10,
    freight_cost: 90,
  });
  assert.match(cpg, /\/invoice-dash\/drilldown/);
  assert.match(cpg, /metric=invoices/);
  assert.match(cpg, /invoice=413767/);
  assert.match(cpg, /[?&]tenant=cpg(?:&|$)/);
  assert.doesNotMatch(cpg, /tenant=all/);

  const bf = freightHref({
    invoice: "609269",
    tenant_tag: "bf",
    freight_billed: 5,
    freight_cost: 40,
  });
  assert.match(bf, /invoice=609269/);
  assert.match(bf, /[?&]tenant=bf(?:&|$)/);
});

test("combined margin-leak invoice row href has top-level tenant=cpg / tenant=bf", function () {
  const cpg = leakHref({
    invoice: "635853",
    tenant_tag: "cpg",
    freight_leak: 20,
    discount_leak: 0,
    cost_leak: 0,
    total_damage: 20,
  });
  assert.match(cpg, /\/invoice-dash\/drilldown/);
  assert.match(cpg, /metric=invoices/);
  assert.match(cpg, /invoice=635853/);
  assert.match(cpg, /[?&]tenant=cpg(?:&|$)/);
  assert.doesNotMatch(cpg, /tenant=all/);

  const bf = leakHref({
    invoice: "628357",
    tenant_tag: "BF",
    freight_leak: 15,
    total_damage: 15,
  });
  assert.match(bf, /invoice=628357/);
  assert.match(bf, /[?&]tenant=bf(?:&|$)/);
});

test("single-mode freight and margin-leak invoice hrefs have no tenant=", function () {
  const freight = freightHref(
    { invoice: "413767", tenant_tag: "cpg", freight_billed: 10, freight_cost: 90 },
    singleScope()
  );
  assert.match(freight, /invoice=413767/);
  assert.doesNotMatch(freight, /tenant=/);

  const leak = leakHref(
    { invoice: "635853", tenant_tag: "cpg", freight_leak: 20, total_damage: 20 },
    singleScope()
  );
  assert.match(leak, /invoice=635853/);
  assert.doesNotMatch(leak, /tenant=/);
});

test("freight and margin-leak pages use invoiceRowDrill and SELECT eater tenant_tag", function () {
  const freightPage = readFileSync("app/invoice-dash/freight/page.tsx", "utf8");
  const leakPage = readFileSync("app/invoice-dash/margin-leak/page.tsx", "utf8");
  const freightRoute = readFileSync("app/api/invoice/freight/route.ts", "utf8");
  const leakRoute = readFileSync("app/api/invoice/margin-leak/route.ts", "utf8");
  assert.match(freightPage, /invoiceRowDrill/);
  assert.match(leakPage, /invoiceRowDrill/);
  assert.match(freightRoute, /TRIM\(h\.tenant_id::text\) as tenant_tag/);
  assert.match(freightRoute, /attachTenantFields\(scope, String\(src\.tenant_tag/);
  assert.match(leakRoute, /TRIM\(h\.tenant_id::text\) as tenant_tag/);
  assert.match(leakRoute, /attachTenantFields\(scope, String\(src\.tenant_tag/);
});
