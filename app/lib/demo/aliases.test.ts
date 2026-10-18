import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyCustomerAliasMentions,
  canonicalCustomerAliasKey,
  collectCustomerAliasBindings,
  demoAlias,
  demoCustomerAlias,
  demoHash,
  isAggregateSubjectKind,
  isCustomerIdentityKind,
  isLedgerOrCompanyKey,
  normalizeAliasKey,
  withCustomerAliasBindings,
} from "./aliases";
import {
  applyDemoOverlay,
  DEMO_UNKNOWN_CUSTOMER,
  overlayCustomerName,
  resolveInformCustomer,
  resolveInformCustomerPair,
} from "./overlay";

test("normalizeAliasKey trims and lower-cases", function () {
  assert.equal(normalizeAliasKey("  0000189 "), "0000189");
  assert.equal(normalizeAliasKey("M.R.  ELECTRIC"), "m.r. electric");
  assert.equal(demoHash("cust:0000189"), demoHash("cust:0000189"));
});

test("demoAlias is stable per kind+key and distinct across kinds", function () {
  assert.equal(demoAlias("customer", "0000189"), demoAlias("customer", "0000189"));
  assert.equal(demoAlias("customer", "0000189"), overlayCustomerName("0000189"));
  assert.notEqual(demoAlias("customer", "0000189"), demoAlias("vendor", "0000189"));
  assert.notEqual(demoAlias("salesman", "H"), demoAlias("customer", "H"));
  assert.match(demoAlias("productLine", "WIRE"), /^[A-Z]+$/);
});

test("ledger and company subjects are not customer identities", function () {
  assert.equal(isCustomerIdentityKind("customer"), true);
  assert.equal(isCustomerIdentityKind("account"), true);
  assert.equal(isCustomerIdentityKind("customer-line"), true);
  assert.equal(isCustomerIdentityKind("ledger"), false);
  assert.equal(isCustomerIdentityKind("company"), false);
  assert.equal(isCustomerIdentityKind("vendor"), false);
  assert.equal(isCustomerIdentityKind("prospect"), false);
  assert.equal(isAggregateSubjectKind("ledger"), true);
  assert.equal(isAggregateSubjectKind("rollup"), true);
  assert.equal(isAggregateSubjectKind("po-set"), true);
  assert.equal(isAggregateSubjectKind("vendor-set"), true);
  assert.equal(isAggregateSubjectKind("vendor"), false);
  assert.equal(isAggregateSubjectKind("prospect"), false);
  assert.equal(isAggregateSubjectKind("contact"), false);
  assert.equal(isAggregateSubjectKind("opportunity"), false);
  assert.equal(isLedgerOrCompanyKey("collections:open-ar"), true);
  assert.equal(isLedgerOrCompanyKey("open-ar"), true);
  assert.equal(isLedgerOrCompanyKey("Open AR"), true);
  assert.equal(isLedgerOrCompanyKey("0000189"), false);
  assert.equal(demoAlias("customer", "collections:open-ar"), "collections:open-ar");
  assert.equal(demoCustomerAlias("Open AR"), "Open AR");
  assert.notEqual(demoCustomerAlias("0000189"), "0000189");

  const payload = applyDemoOverlay({
    items: [
      { id: "collections:open-ar", kind: "ledger", name: "Open AR", title: "Open AR watch" },
      { subject: { kind: "ledger", key: "open-ar", name: "Open AR" }, title: "Ledger Open AR" },
    ],
  });
  assert.equal(payload.items[0].id, "collections:open-ar");
  assert.equal(payload.items[0].name, "Open AR");
  assert.equal(payload.items[0].title.indexOf("Open AR") >= 0, true);
  assert.equal(payload.items[1].subject.name, "Open AR");
  assert.equal(payload.items[1].title.indexOf("Open AR") >= 0, true);
});

test("demoCustomerAlias maps cust_num and the real name to the same alias", function () {
  const cust = "0000189";
  const real = "M.R. ELECTRIC";
  const fromNum = demoCustomerAlias(cust);
  const fromPair = demoCustomerAlias(real, { custNum: cust, name: real });
  assert.equal(fromNum, fromPair);
  assert.equal(canonicalCustomerAliasKey(real, { custNum: cust }), normalizeAliasKey(cust));
  assert.notEqual(fromNum, real);
});

test("360 payload, brief/risks, variance, and scorecard share one Demo alias", function () {
  const cust = "0000189";
  const real = "M.R. ELECTRIC";
  const alias = overlayCustomerName(cust);
  const payload = applyDemoOverlay({
    selectedCustomer: cust,
    identity: { cust: cust, name: real, letter: "A", letterLabel: "Top of the peer book" },
    mikeBrief: {
      health: "Strained",
      headline: real + " is behind peers.",
      text: "Call " + real + " this week.",
      drivers: [real + " YTD is soft."],
      risks: [
        {
          id: "score",
          title: "Scorecard slide at " + real,
          metric: "Peer rank",
          why: real + " dropped versus the book.",
          href: "/executive-scorecards/customer?customer=" + cust,
        },
      ],
    },
    scorecard: { selected: { cust: cust, name: real, score: 41, ytd: 672000 } },
    variance: {
      customer: cust,
      customerName: real,
      products: [{ sku: "A", label: "A", ytd: 10, lytd: 20 }],
    },
  });

  const names = [
    payload.identity.name,
    payload.scorecard.selected.name,
    payload.variance.customerName,
  ];
  for (let i = 0; i < names.length; i++) {
    assert.equal(names[i], alias);
    assert.notEqual(names[i], real);
  }
  const blob = JSON.stringify(payload);
  assert.equal(blob.indexOf(real), -1);
  assert.equal(payload.mikeBrief.headline.indexOf(alias) >= 0, true);
  assert.equal(payload.mikeBrief.text.indexOf(alias) >= 0, true);
  assert.equal(payload.mikeBrief.drivers[0].indexOf(alias) >= 0, true);
  assert.equal(payload.mikeBrief.risks[0].title.indexOf(alias) >= 0, true);
  assert.equal(payload.mikeBrief.risks[0].why.indexOf(alias) >= 0, true);
  const unique = names.filter(function (n, idx) {
    return names.indexOf(n) === idx;
  });
  assert.equal(unique.length, 1);

  const pairs = [{ custNum: cust, name: real }];
  assert.equal(resolveInformCustomer(alias, pairs), real);
  assert.equal(resolveInformCustomer(real, pairs), DEMO_UNKNOWN_CUSTOMER);
  const resolved = resolveInformCustomerPair(alias, pairs);
  assert.equal(resolved.name, real);
  assert.equal(resolved.custNum, cust);
});

test("bindings collected from a payload make overlayCustomerName(name) match cust_num", function () {
  const bindings = collectCustomerAliasBindings({
    identity: { cust: "0000189", name: "M.R. ELECTRIC" },
  });
  assert.equal(bindings.nameToCust["m.r. electric"], "0000189");
  const inside = withCustomerAliasBindings(bindings, function () {
    return overlayCustomerName("M.R. ELECTRIC");
  });
  assert.equal(inside, overlayCustomerName("0000189"));
  assert.notEqual(overlayCustomerName("M.R. ELECTRIC"), overlayCustomerName("0000189"));
  const mentioned = withCustomerAliasBindings(bindings, function () {
    return applyCustomerAliasMentions("Call M.R. ELECTRIC this week.");
  });
  assert.equal(mentioned.indexOf(overlayCustomerName("0000189")) >= 0, true);
  assert.equal(mentioned.indexOf("M.R. ELECTRIC"), -1);
});
