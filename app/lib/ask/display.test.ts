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
