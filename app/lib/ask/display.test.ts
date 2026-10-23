import test from "node:test";
import assert from "node:assert/strict";
import { overlaySalesmanName } from "../demo/overlay";
import {
  overlayAskLinkList,
  overlayAskSalesmanHref,
  overlayAskSalesmanMentions,
  overlayAskVisibleSalesmanLinks,
  polishAskAnswer,
  rewriteAskPlaceholderUrls,
  sanitizeAskHref,
  sanitizeAskLinkList,
  scopeAskProseDashLinks,
  stripAskMarkdownBold,
} from "./display";

test("Ask Mike strips literal markdown bold markers", function () {
  assert.equal(stripAskMarkdownBold("Open with the **next step** on Panel upgrade."), "Open with the next step on Panel upgrade.");
  assert.equal(polishAskAnswer("**60-second brief** for Flint Works Co."), "60-second brief for Flint Works Co.");
});

test("Ask Mike rewrites yourcrm.com placeholders to in-app CRM paths", function () {
  assert.equal(sanitizeAskHref("https://yourcrm.com/accounts/0000238"), "/crm/accounts/0000238");
  assert.equal(sanitizeAskHref("https://www.yourcrm.com/crm/accounts/0000238"), "/crm/accounts/0000238");
  assert.equal(sanitizeAskHref("/crm/accounts/0000238"), "/crm/accounts/0000238");
  assert.equal(sanitizeAskHref("https://yourcrm.com"), "/crm");
  assert.equal(
    rewriteAskPlaceholderUrls("Open https://yourcrm.com/opportunities next."),
    "Open /crm/opportunities next."
  );
  const steps = sanitizeAskLinkList([
    { label: "Open this account", href: "https://yourcrm.com/accounts/0000238" },
    { label: "Pipeline", href: "/crm/opportunities" },
  ]);
  assert.equal(steps[0].href, "/crm/accounts/0000238");
  assert.equal(steps[1].href, "/crm/opportunities");
  assert.doesNotMatch(JSON.stringify(steps), /yourcrm\.com/);
});

test("Ask Mike rewrites example.com and your-dashboard-url to in-app paths", function () {
  assert.equal(sanitizeAskHref("https://example.com/invoice-dash/variance"), "/invoice-dash/variance");
  assert.equal(sanitizeAskHref("https://example.com/executive-scorecards/sales"), "/executive-scorecards/sales");
  assert.equal(sanitizeAskHref("https://your-dashboard-url/sales-scorecard"), "/executive-scorecards/sales");
  assert.equal(
    rewriteAskPlaceholderUrls("Open https://example.com/invoice-dash/variance next."),
    "Open /invoice-dash/variance next."
  );
  assert.equal(
    rewriteAskPlaceholderUrls("See https://your-dashboard-url/executive-overview"),
    "See /executive-overview"
  );
  assert.doesNotMatch(polishAskAnswer("Drivers at https://example.com/dashboard"), /example\.com/);
  assert.doesNotMatch(polishAskAnswer("Open your-dashboard-url for the grade."), /your-dashboard-url/);
});

test("Demo Ask Mike links overlay Inform salesman query params", function () {
  const demo = overlaySalesmanName("NATHAN WEISS");
  const plus = encodeURIComponent(demo).replace(/%20/g, "+");
  const href = overlayAskSalesmanHref("/invoice-dash/variance?salesman=NATHAN+WEISS&compare=mom");
  assert.equal(href.indexOf("NATHAN"), -1);
  assert.equal(href.indexOf("WEISS"), -1);
  assert.ok(href.indexOf("salesman=" + plus) >= 0 || href.indexOf("salesman=" + encodeURIComponent(demo)) >= 0);
  const threeSixty = overlayAskSalesmanHref("/mikes-360/salesman?salesman=NATHAN+WEISS");
  assert.equal(threeSixty.indexOf("NATHAN"), -1);
  assert.ok(threeSixty.indexOf("salesman=" + plus) >= 0 || threeSixty.indexOf("salesman=" + encodeURIComponent(demo)) >= 0);
  const md = overlayAskVisibleSalesmanLinks(
    "See [Open Invoice Variance](/invoice-dash/variance?salesman=NATHAN+WEISS&compare=mom) or [Invoice Overview](/invoice-dash/overview?salesman=NATHAN+WEISS)."
  );
  assert.equal(md.indexOf("NATHAN"), -1);
  assert.equal(md.indexOf("WEISS"), -1);
  assert.ok(md.indexOf(demo.replace(/ /g, "+")) >= 0 || md.indexOf(demo) >= 0);
  const again = overlayAskVisibleSalesmanLinks(md);
  assert.equal(again, md);
  const mentioned = overlayAskSalesmanMentions(
    "Open Invoice Variance for NATHAN WEISS.",
    ["NATHAN WEISS"]
  );
  assert.equal(mentioned.indexOf("NATHAN WEISS"), -1);
  assert.match(mentioned, new RegExp(demo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  const steps = overlayAskLinkList([
    { label: "Open Invoice Variance", href: "/invoice-dash/variance?salesman=NATHAN+WEISS&compare=mom" },
  ]);
  assert.equal(String(steps[0].href).indexOf("NATHAN"), -1);
});

const BX122_MARGIN = "/invoice-dash/margin?year=2026&tenant=yb&product=yb%3ABX122";
const BX122_ORDERS = "/open-order-dash/orders?year=2026&tenant=yb&product=yb%3ABX122";

test("scopeAskProseDashLinks rewrites margin markdown to the scoped step href", function () {
  const out = scopeAskProseDashLinks(
    "See [Review invoice margin on this SKU](/invoice-dash/margin) next.",
    [{ label: "Review invoice margin on this SKU", href: BX122_MARGIN }]
  );
  assert.match(out, /product=yb%3ABX122/);
  assert.match(out, /\[Review invoice margin on this SKU\]\(\/invoice-dash\/margin\?/);
});

test("scopeAskProseDashLinks rewrites a bare orders path to the scoped step", function () {
  const out = scopeAskProseDashLinks("Open /open-order-dash/orders for this SKU.", [
    { label: "Open Orders", href: BX122_ORDERS },
  ]);
  assert.match(out, /product=yb%3ABX122/);
  assert.equal(out.indexOf("/open-order-dash/orders?") >= 0, true);
});

test("scopeAskProseDashLinks strips an unscoped margin link when no matching scoped step exists", function () {
  const out = scopeAskProseDashLinks(
    "See [Review invoice margin on this SKU](/invoice-dash/margin) next.",
    [{ label: "Open Orders", href: BX122_ORDERS }]
  );
  assert.equal(out, "See Review invoice margin on this SKU next.");
  assert.equal(out.indexOf("/invoice-dash/margin"), -1);
});

test("scopeAskProseDashLinks is a no-op on a non-SKU house answer", function () {
  const text =
    "See [Margin Report](/invoice-dash/margin?year=2026) or open /mikes-360/customer?customer=123 and /invoice-dash/overview.";
  const out = scopeAskProseDashLinks(text, [
    { label: "Margin Report", href: "/invoice-dash/margin?year=2026" },
    { label: "Customer 360", href: "/mikes-360/customer?customer=123" },
  ]);
  assert.equal(out, text);
});

test("scopeAskProseDashLinks leaves an unqualified product=BX122 step href as-is", function () {
  const href = "/invoice-dash/margin?product=BX122";
  const out = scopeAskProseDashLinks("See [Review invoice margin on this SKU](/invoice-dash/margin).", [
    { label: "Review invoice margin on this SKU", href: href },
  ]);
  assert.match(out, /product=BX122/);
  assert.doesNotMatch(out, /yb%3A|tenant=/);
});

test("Demo overlay rewrites salesman= and keeps product= on scoped prose links", function () {
  const demo = overlaySalesmanName("NATHAN WEISS");
  const scoped = scopeAskProseDashLinks(
    "See [Review invoice margin on this SKU](/invoice-dash/margin?salesman=NATHAN+WEISS).",
    [
      {
        label: "Review invoice margin on this SKU",
        href: BX122_MARGIN + "&salesman=NATHAN+WEISS",
      },
    ]
  );
  const shown = overlayAskVisibleSalesmanLinks(scoped);
  assert.equal(shown.indexOf("NATHAN"), -1);
  assert.equal(shown.indexOf("WEISS"), -1);
  assert.match(shown, /product=yb%3ABX122/);
  assert.ok(shown.indexOf(demo.replace(/ /g, "+")) >= 0 || shown.indexOf(demo) >= 0);
});
