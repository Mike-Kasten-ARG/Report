import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { NextResponse } from "next/server";
import { readFileSync } from "node:fs";
import type { AskContext } from "./askTools";

const captured: string[] = [];

function jsonGet(body: unknown) {
  return {
    namedExports: {
      GET: async function (req: Request) {
        captured.push(req.url);
        return NextResponse.json(body);
      },
    },
  };
}

mock.module(new URL("./demo/session.ts", import.meta.url).href, {
  namedExports: {
    sessionDemoEnabled: async function () {
      return false;
    },
  },
});

mock.module(
  new URL("../api/invoice/margin/route.ts", import.meta.url).href,
  jsonGet({
    vsLabel: "vs LYTD",
    salesYtd: 1,
    marginYtd: 1,
    needsAttention: [],
  })
);
mock.module(
  new URL("../api/open-orders/route.ts", import.meta.url).href,
  jsonGet({ kpis: {}, status: [], aging: [] })
);
mock.module(new URL("../api/quotes/route.ts", import.meta.url).href, jsonGet({ kpis: {} }));

function skuCtx(product: string): AskContext {
  return {
    request: new Request("http://local.test/api/ask"),
    companyTag: "yb",
    year: "2026",
    month: "all",
    salesman: "all",
    branch: "all",
    product: product,
  };
}

test("askSearchParams and href include a tenant-qualified product", async function () {
  const { askSearchParams, askDashHref, askProductParam, askToolAcceptsProduct, openaiAskTools } = await import(
    "./askTools"
  );
  const ctx = skuCtx("yb:BX122");
  assert.equal(askProductParam(ctx), "yb:BX122");
  const qs = askSearchParams(ctx);
  assert.equal(qs.get("product"), "yb:BX122");
  assert.match(qs.toString(), /product=yb%3ABX122/);
  assert.match(askDashHref(ctx, "/invoice-dash/margin"), /product=yb%3ABX122/);
  assert.match(askDashHref(ctx, "/open-order-dash/orders"), /product=yb%3ABX122/);
  assert.equal(askToolAcceptsProduct("get_invoice_margin"), true);
  assert.equal(askToolAcceptsProduct("get_open_orders_summary"), true);
  assert.equal(askToolAcceptsProduct("get_returns_overview"), true);
  assert.equal(askToolAcceptsProduct("get_inventory_shorts"), true);
  assert.equal(askToolAcceptsProduct("get_inventory_gmroi"), true);
  assert.equal(askToolAcceptsProduct("get_product_360"), true);
  const tools = openaiAskTools();
  const margin = tools.find(function (row) {
    return row.function.name === "get_invoice_margin";
  });
  assert.ok(margin && margin.function.parameters.properties.product);
});

test("get_invoice_margin and get_open_orders_summary scope query and chip hrefs", async function () {
  const { runAskTool } = await import("./askTools");
  captured.length = 0;
  const ctx = skuCtx("yb:BX122");
  const margin = await runAskTool("get_invoice_margin", ctx, { product: "yb:BX122" });
  assert.equal(margin.ok, true, String(margin.error || ""));
  const marginHref = String((margin.sources && margin.sources[0] && margin.sources[0].href) || "");
  assert.match(marginHref, /product=yb%3ABX122/);
  const marginStep = (margin.nextSteps || []).find(function (row) {
    return /margin/i.test(row.label);
  });
  assert.ok(marginStep);
  assert.match(marginStep.href, /product=yb%3ABX122/);
  const marginReq = captured.find(function (url) {
    return url.indexOf("/api/invoice/margin") >= 0;
  });
  assert.ok(marginReq);
  assert.match(marginReq, /product=yb%3ABX122|product=yb:BX122/);

  captured.length = 0;
  const orders = await runAskTool("get_open_orders_summary", ctx, { product: "yb:BX122" });
  assert.equal(orders.ok, true, String(orders.error || ""));
  const ordersHref = String((orders.sources && orders.sources[0] && orders.sources[0].href) || "");
  assert.match(ordersHref, /product=yb%3ABX122/);
  const ordersReq = captured.find(function (url) {
    return url.indexOf("/api/open-orders") >= 0;
  });
  assert.ok(ordersReq);
  assert.match(ordersReq, /product=yb%3ABX122|product=yb:BX122/);
});

test("Ask product helpers stay on the tool and run wiring", function () {
  const tools = readFileSync("app/lib/askTools.ts", "utf8");
  const run = readFileSync("app/lib/ask/run.ts", "utf8");
  assert.match(tools, /askProductParam/);
  assert.match(tools, /tenantQualifiedSku/);
  assert.match(tools, /product: askProductParam\(ctx\)/);
  assert.match(tools, /if \(product\) params.set\("product", product\)/);
  assert.match(run, /askToolAcceptsProduct\(name\)/);
  assert.doesNotMatch(run, /name === "get_product_360"\) args\.product/);
});
