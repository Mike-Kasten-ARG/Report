import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyAskSkuLinkGuard } from "./run";

const BX122 = "BX122";
const SCOPED_MARGIN = "/invoice-dash/margin?year=2026&tenant=yb&product=yb%3ABX122";
const SCOPED_ORDERS = "/open-order-dash/orders?year=2026&tenant=yb&product=yb%3ABX122";

function collectDashHrefs(answer: string, nextSteps: { href: string }[], sources: { href: string }[]) {
  const hrefs: string[] = [];
  const md = /\]\(([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = md.exec(answer))) hrefs.push(match[1]);
  const bare = /\/(?:invoice-dash|open-order-dash|inventory-dash|returns-dash|mikes-360)\/[\w-]+(?:\?[^\s)]*)?/g;
  while ((match = bare.exec(answer))) hrefs.push(match[0]);
  for (let i = 0; i < nextSteps.length; i++) hrefs.push(nextSteps[i].href);
  for (let i = 0; i < sources.length; i++) hrefs.push(sources[i].href);
  return hrefs;
}

test("a BX122 Ask turn scopes every margin and orders link in the answer and nextSteps", function () {
  const guarded = applyAskSkuLinkGuard(
    "Review invoice margin on this SKU at [Review invoice margin on this SKU](/invoice-dash/margin). Open outstanding orders for this SKU at /open-order-dash/orders.",
    [{ label: "Margin Report", href: SCOPED_MARGIN }],
    [
      { label: "Open Margin Report", href: "/invoice-dash/margin" },
      { label: "Open Orders", href: SCOPED_ORDERS },
      { label: "Open Product 360", href: "/mikes-360/product?year=2026&tenant=yb&product=yb%3ABX122" },
    ],
    { product: "yb:BX122", tools: ["get_product_360", "get_invoice_margin"] }
  );
  const hrefs = collectDashHrefs(guarded.answer, guarded.nextSteps, guarded.sources);
  assert.ok(hrefs.length);
  for (let i = 0; i < hrefs.length; i++) {
    const href = hrefs[i];
    if (!/\/invoice-dash\/margin|\/open-order-dash\/orders/.test(href)) continue;
    assert.match(href, /product=|prod=/);
    assert.match(href, new RegExp(BX122));
  }
  assert.match(guarded.answer, /product=yb%3ABX122/);
  const marginStep = guarded.nextSteps.find(function (row) {
    return row.href.indexOf("/invoice-dash/margin") === 0;
  });
  assert.ok(marginStep);
  assert.match(marginStep.href, /product=yb%3ABX122/);
  assert.equal(SCOPED_MARGIN.indexOf("BX122") >= 0, true);
});

test("run.ts forwards page product to every product-accepting tool and applies the SKU guard", function () {
  const src = readFileSync("app/lib/ask/run.ts", "utf8");
  assert.match(src, /askToolAcceptsProduct\(name\)/);
  assert.match(src, /applyAskSkuLinkGuard/);
  assert.match(src, /scopeAskProseDashLinks/);
  assert.doesNotMatch(src, /if \(product && name === "get_product_360"\)/);
});

test("applyAskSkuLinkGuard leaves a non-SKU house answer unchanged", function () {
  const text =
    "See [Margin Report](/invoice-dash/margin?year=2026) or open /mikes-360/customer?customer=123 and /invoice-dash/overview.";
  const sources = [{ label: "Margin Report", href: "/invoice-dash/margin?year=2026" }];
  const steps = [{ label: "Customer 360", href: "/mikes-360/customer?customer=123" }];
  const guarded = applyAskSkuLinkGuard(text, sources, steps, { tools: ["get_invoice_kpis"] });
  assert.equal(guarded.answer, text);
  assert.equal(guarded.sources[0].href, sources[0].href);
  assert.equal(guarded.nextSteps[0].href, steps[0].href);
});
