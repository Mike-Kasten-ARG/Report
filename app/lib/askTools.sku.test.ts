import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { readFileSync } from "node:fs";
import type { AskContext } from "./askTools";
import { rememberProductLineCandidates, resetProductLineAliasMapForTests } from "./demo/productLineAlias";
import { overlaySkuAlias } from "./demo/skuAlias";

let demoSessionOn = false;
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
      return demoSessionOn;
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

const captured360: { product?: string; productTenant?: string }[] = [];
mock.module(new URL("./mikes360/product360.ts", import.meta.url).href, {
  namedExports: {
    loadProduct360: async function (opts: { product?: string; productTenant?: string }) {
      captured360.push({ product: opts.product, productTenant: opts.productTenant });
      return {
        identity: { product: opts.product },
        sales: { ytd: 707000, lytd: 1, gp: 99000, gpPct: 14 },
        inventory: { data: { kpis: {} } },
        orders: { data: { kpis: {} } },
        returns: { data: { kpis: {} } },
        mikeBrief: { health: "Healthy", headline: "ok", drivers: [], risks: [], actions: [] },
        sources: [],
      };
    },
  },
});

afterEach(function () {
  demoSessionOn = false;
  captured360.length = 0;
  resetProductLineAliasMapForTests();
});

function skuCtx(product: string, demo?: boolean): AskContext {
  return {
    request: new Request("http://local.test/api/ask"),
    companyTag: "yb",
    year: "2026",
    month: "all",
    salesman: "all",
    branch: "all",
    product: product,
    demo: demo,
  };
}

test("askSearchParams and href include a tenant-qualified product only when extra is passed", async function () {
  const {
    askSearchParams,
    askDashHref,
    askProductParam,
    askProductHrefParam,
    askToolAcceptsProduct,
    openaiAskTools,
  } = await import("./askTools");
  const ctx = skuCtx("yb:BX122");
  assert.equal(askProductParam(ctx), "yb:BX122");
  assert.equal(askProductHrefParam(ctx), "yb:BX122");
  assert.equal(askSearchParams(ctx).get("product"), null);
  const qs = askSearchParams(ctx, { product: askProductParam(ctx) });
  assert.equal(qs.get("product"), "yb:BX122");
  assert.match(qs.toString(), /product=yb%3ABX122/);
  assert.equal(askDashHref(ctx, "/invoice-dash/margin").indexOf("product="), -1);
  assert.match(askDashHref(ctx, "/invoice-dash/margin", { product: askProductHrefParam(ctx) }), /product=yb%3ABX122/);
  assert.match(askDashHref(ctx, "/open-order-dash/orders", { product: askProductHrefParam(ctx) }), /product=yb%3ABX122/);
  assert.equal(askToolAcceptsProduct("get_invoice_margin"), true);
  assert.equal(askToolAcceptsProduct("get_open_orders_summary"), true);
  assert.equal(askToolAcceptsProduct("get_product_360"), true);
  assert.equal(askToolAcceptsProduct("get_returns_overview"), false);
  assert.equal(askToolAcceptsProduct("get_inventory_shorts"), false);
  assert.equal(askToolAcceptsProduct("get_inventory_gmroi"), false);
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

test("non-Demo session ignores a warm Demo lookup and keeps yb:BX-122", async function () {
  rememberProductLineCandidates("yb", ["BX"]);
  const alias = overlaySkuAlias("BX-122", ["BX"], "yb");
  assert.notEqual(alias, "BX-122");
  const { runAskTool, askProductParam, askProductHrefParam } = await import("./askTools");
  const ctx = skuCtx("yb:BX-122");
  assert.equal(askProductParam(ctx), "yb:BX-122");
  assert.equal(askProductHrefParam(ctx), "yb:BX-122");
  assert.equal(String(askProductParam(ctx)).indexOf("__demo_unknown_sku__"), -1);
  assert.equal(String(askProductHrefParam(ctx)).indexOf(alias), -1);

  captured.length = 0;
  const margin = await runAskTool("get_invoice_margin", ctx, { product: "yb:BX-122" });
  assert.equal(margin.ok, true, String(margin.error || ""));
  const marginReq = captured.find(function (url) {
    return url.indexOf("/api/invoice/margin") >= 0;
  });
  assert.ok(marginReq);
  assert.match(marginReq, /product=yb%3ABX-122/);
  assert.equal(marginReq.indexOf("__demo_unknown_sku__"), -1);
  assert.equal(marginReq.indexOf(alias), -1);
  const chips = JSON.stringify({ sources: margin.sources, nextSteps: margin.nextSteps });
  assert.match(chips, /product=yb%3ABX-122/);
  assert.equal(chips.indexOf("__demo_unknown_sku__"), -1);
  assert.equal(chips.indexOf(alias), -1);
  assert.equal(chips.indexOf("FLINT"), -1);
});

test("Demo margin chips keep the alias and the query uses the real SKU", async function () {
  demoSessionOn = true;
  rememberProductLineCandidates("yb", ["BX"]);
  const alias = overlaySkuAlias("BX-122", ["BX"], "yb");
  assert.notEqual(alias, "BX-122");
  assert.equal(alias.indexOf("BX-122"), -1);
  const { runAskTool, askProductParam, askProductHrefParam } = await import("./askTools");
  const ctx = skuCtx(alias, true);
  assert.match(String(askProductParam(ctx)), /BX-122/);
  assert.equal(String(askProductHrefParam(ctx)).indexOf("BX-122"), -1);
  assert.match(String(askProductHrefParam(ctx)), /FLINT|ALDER|BEACON|CEDAR|GROVE|IVORY|KEEL|LUMEN|RIDGE|VALE|WILLOW|UMBER/);

  captured.length = 0;
  const margin = await runAskTool("get_invoice_margin", ctx, { product: alias });
  assert.equal(margin.ok, true, String(margin.error || ""));
  const marginReq = captured.find(function (url) {
    return url.indexOf("/api/invoice/margin") >= 0;
  });
  assert.ok(marginReq);
  assert.match(marginReq, /product=yb%3ABX-122|product=yb:BX-122|product=BX-122/);
  const chips = JSON.stringify({ sources: margin.sources, nextSteps: margin.nextSteps });
  assert.equal(chips.indexOf("BX-122"), -1, chips);
  assert.ok(chips.indexOf(alias) >= 0 || chips.indexOf(encodeURIComponent(alias)) >= 0, chips);

  const taggedAlias = "yb:" + alias;
  const taggedCtx = skuCtx(taggedAlias, true);
  assert.equal(String(askProductParam(taggedCtx)).indexOf("__demo_unknown_sku__"), -1);
  assert.match(String(askProductParam(taggedCtx)), /BX-122/);
  assert.equal(String(askProductHrefParam(taggedCtx)).indexOf("BX-122"), -1);
  captured.length = 0;
  const tagged = await runAskTool("get_invoice_margin", taggedCtx, { product: taggedAlias });
  assert.equal(tagged.ok, true, String(tagged.error || ""));
  const taggedReq = captured.find(function (url) {
    return url.indexOf("/api/invoice/margin") >= 0;
  });
  assert.ok(taggedReq);
  assert.match(taggedReq, /product=yb%3ABX-122|product=yb:BX-122/);
  assert.equal(taggedReq.indexOf("__demo_unknown_sku__"), -1);
  const taggedChips = JSON.stringify({ sources: tagged.sources, nextSteps: tagged.nextSteps });
  assert.equal(taggedChips.indexOf("BX-122"), -1, taggedChips);
  assert.equal(taggedChips.indexOf("__demo_unknown_sku__"), -1);
});

test("get_product_360 parses tag:SKU and keeps tenant-qualified hrefs", async function () {
  const { runAskTool, askProductHrefParam } = await import("./askTools");
  const ctx = skuCtx("yb:BX122");
  const result = await runAskTool("get_product_360", ctx, { product: "YB:BX122" });
  assert.equal(result.ok, true, String(result.error || ""));
  assert.equal(captured360.length, 1);
  assert.equal(captured360[0].product, "BX122");
  assert.equal(String(captured360[0].productTenant).toLowerCase(), "yb");
  assert.equal(askProductHrefParam(ctx), "yb:BX122");
  const hrefs = JSON.stringify({ sources: result.sources, nextSteps: result.nextSteps });
  assert.match(hrefs, /product=yb%3ABX122|product=YB%3ABX122|product=yb:BX122/);
});

test("get_product_360 Demo alias with a tag prefix decodes only in Demo and stays aliased on hrefs", async function () {
  demoSessionOn = true;
  rememberProductLineCandidates("yb", ["BX"]);
  const alias = overlaySkuAlias("BX-122", ["BX"], "yb");
  assert.notEqual(alias, "BX-122");
  const { runAskTool, askProductHrefParam, askProductParam } = await import("./askTools");
  const taggedAlias = "yb:" + alias;
  const ctx = skuCtx(taggedAlias, true);
  const result = await runAskTool("get_product_360", ctx, { product: taggedAlias });
  assert.equal(result.ok, true, String(result.error || ""));
  assert.equal(captured360.length, 1);
  assert.equal(captured360[0].product, alias);
  assert.equal(captured360[0].productTenant, "yb");
  assert.equal(String(captured360[0].product).indexOf("BX-122"), -1);
  assert.match(String(askProductParam(ctx)), /BX-122/);
  assert.equal(String(askProductHrefParam(ctx)).indexOf("BX-122"), -1);
  const hrefs = JSON.stringify({ sources: result.sources, nextSteps: result.nextSteps });
  assert.equal(hrefs.indexOf("BX-122"), -1, hrefs);
  assert.ok(hrefs.indexOf(alias) >= 0 || hrefs.indexOf(encodeURIComponent(alias)) >= 0, hrefs);
});

test("Ask product helpers stay on the tool and run wiring", function () {
  const tools = readFileSync("app/lib/askTools.ts", "utf8");
  const run = readFileSync("app/lib/ask/run.ts", "utf8");
  assert.match(tools, /askProductParam/);
  assert.match(tools, /askProductHrefParam/);
  assert.match(tools, /askProductQueryExtra/);
  assert.match(tools, /askProductHrefExtra/);
  assert.match(tools, /tenantQualifiedSku/);
  assert.match(run, /askToolAcceptsProduct\(name\)/);
  assert.match(tools, /const demoOn = await sessionDemoEnabled\(\)/);
  assert.match(tools, /demo: demoOn/);
  assert.match(tools, /if \(!demoOn\) return raw/);
  assert.match(tools, /Margin Report for this SKU/);
  assert.doesNotMatch(run, /name === "get_product_360"\) args\.product/);
  assert.doesNotMatch(tools, /name: "get_returns_overview"[\s\S]{0,220}product: PRODUCT_ARG/);
  assert.doesNotMatch(tools, /name: "get_inventory_shorts"[\s\S]{0,180}product: PRODUCT_ARG/);
  assert.doesNotMatch(tools, /name: "get_inventory_gmroi"[\s\S]{0,220}product: PRODUCT_ARG/);
});
