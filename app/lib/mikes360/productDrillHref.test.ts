import assert from "node:assert/strict";
import { test } from "node:test";
import { parseYearMonth } from "../parseYearMonth";
import { ytdLytdWindow } from "../years";
import {
  product360InventoryHref,
  product360MarginHref,
  product360OrdersHref,
  product360ReturnsHref,
  product360SalesDrillHref,
  tenantQualifiedSku,
} from "./productDrillHref";

const NOW = new Date("2026-10-22T15:00:00Z");

test("product YTD and LYTD cards keep their own date windows", function () {
  const period = ytdLytdWindow(null, null, NOW);
  const filters = { year: null, month: null, salesman: null, branch: null, productLine: null, priceGroup: null };
  const ytdHref = product360SalesDrillHref(filters, "BX122", period.ytdStart, period.ytdEnd);
  const lytdHref = product360SalesDrillHref(filters, "BX122", period.lytdStart, period.lytdEnd);
  assert.equal(ytdHref.indexOf("product=BX122") >= 0, true);
  assert.equal(ytdHref.indexOf("from=" + period.ytdStart) >= 0, true);
  assert.equal(ytdHref.indexOf("to=" + period.ytdEnd) >= 0, true);
  assert.equal(lytdHref.indexOf("from=" + period.lytdStart) >= 0, true);
  assert.equal(lytdHref.indexOf("to=" + period.lytdEnd) >= 0, true);
  assert.notEqual(ytdHref, lytdHref);

  const ytdParsed = parseYearMonth(new Request("http://local" + ytdHref), NOW);
  const lytdParsed = parseYearMonth(new Request("http://local" + lytdHref), NOW);
  assert.equal(ytdParsed.startDate, period.ytdStart);
  assert.equal(ytdParsed.endDate, period.ytdEnd);
  assert.equal(lytdParsed.startDate, period.lytdStart);
  assert.equal(lytdParsed.endDate, period.lytdEnd);
});

test("product 360 margin and orders links carry the SKU in the URL", function () {
  const period = ytdLytdWindow(null, null, NOW);
  const filters = { year: null, month: null, salesman: null, branch: null, productLine: null, priceGroup: null };
  const margin = product360MarginHref(filters, "BX122", period.ytdStart, period.ytdEnd);
  const orders = product360OrdersHref(filters, "BX122");
  assert.equal(margin.indexOf("/invoice-dash/margin?") === 0, true);
  assert.equal(margin.indexOf("product=BX122") >= 0, true);
  assert.equal(margin.indexOf("from=" + period.ytdStart) >= 0, true);
  assert.equal(orders.indexOf("/open-order-dash/orders?") === 0, true);
  assert.equal(orders.indexOf("product=BX122") >= 0, true);
  assert.equal(parseYearMonth(new Request("http://local" + margin), NOW).product, "BX122");
  assert.equal(parseYearMonth(new Request("http://local" + orders), NOW).product, "BX122");
});

test("product 360 SKU links keep All tenant-agnostic and a rep lock on top", function () {
  const period = ytdLytdWindow(null, null, NOW);
  const allHref = product360MarginHref(
    { tenant: "all", salesman: null },
    "BX122",
    period.ytdStart,
    period.ytdEnd
  );
  assert.equal(allHref.indexOf("product=BX122") >= 0, true);
  assert.equal(allHref.indexOf("salesman=") >= 0, false);
  const allParsed = parseYearMonth(new Request("http://local" + allHref), NOW);
  assert.equal(allParsed.product, "BX122");
  assert.equal(allParsed.productTenant, "");
  assert.equal(allParsed.salesman, null);

  const lockedHref = product360OrdersHref({ salesman: "CT", tenant: "cpg" }, "BX122");
  assert.equal(lockedHref.indexOf("product=cpg%3ABX122") >= 0, true);
  assert.equal(lockedHref.indexOf("salesman=CT") >= 0, true);
  const locked = parseYearMonth(new Request("http://local" + lockedHref), NOW, {
    mode: "forced",
    userType: "salesman",
    assignedCodes: ["CT", "H"],
  });
  assert.equal(locked.product, "BX122");
  assert.equal(locked.productTenant, "cpg");
  assert.equal(locked.salesman, "CT");

  assert.equal(tenantQualifiedSku({ tenant: "all" }, "BX122"), "BX122");
  assert.equal(tenantQualifiedSku({ tenant: "yb" }, "BX122"), "yb:BX122");
  const ybHref = product360MarginHref({ tenant: "yb" }, "BX122", period.ytdStart, period.ytdEnd);
  assert.equal(ybHref.indexOf("product=yb%3ABX122") >= 0, true);
  assert.equal(parseYearMonth(new Request("http://local" + ybHref), NOW).productTenant, "yb");

  const inv = product360InventoryHref({ tenant: "yb" }, "BX122", "/inventory-dash/overview");
  const gmroi = product360InventoryHref({ tenant: "yb" }, "BX122", "/inventory-dash/gmroi");
  const shorts = product360InventoryHref({ tenant: "yb" }, "BX122", "/inventory-dash/shorts");
  const returns = product360ReturnsHref({ tenant: "yb" }, "BX122");
  assert.equal(inv.indexOf("prod=yb%3ABX122") >= 0, true);
  assert.equal(gmroi.indexOf("prod=yb%3ABX122") >= 0, true);
  assert.equal(shorts.indexOf("prod=yb%3ABX122") >= 0, true);
  assert.equal(returns.indexOf("product=yb%3ABX122") >= 0, true);
  assert.equal(product360InventoryHref({ tenant: "all" }, "BX122", "/inventory-dash/overview").indexOf("prod=BX122") >= 0, true);
});
