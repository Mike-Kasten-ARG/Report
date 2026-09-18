import test from "node:test";
import assert from "node:assert/strict";
import {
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
