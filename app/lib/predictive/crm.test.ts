import assert from "node:assert/strict";
import { test } from "node:test";
import {
  predictCrmAccountHold,
  predictCrmContactGap,
  predictCrmPipelineSlip,
  predictCrmProspectStall,
  predictCrmQuoteExpiry,
} from "./crmPredict";

const TODAY = "2026-09-18";

test("predictCrmPipelineSlip labels overdue and dateless aging opps", function () {
  const rows = predictCrmPipelineSlip(
    [
      {
        id: "o1",
        name: "Pump package",
        stage: "Quote",
        amount: 12000,
        closeDate: "2026-09-01",
        createdAt: "2026-07-01",
        accountName: "Acme",
        owner: "Pat",
        probability: 20,
        quoteCount: 0,
      },
      {
        id: "o2",
        name: "Won already",
        stage: "Won",
        amount: 5000,
        closeDate: "2026-09-01",
      },
      {
        id: "o3",
        name: "Fresh lead",
        stage: "Lead",
        amount: 800,
        closeDate: "2026-12-01",
        createdAt: "2026-09-17",
      },
    ],
    TODAY
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].type, "crm_pipeline_slip");
  assert.match(rows[0].forecast, /^Prediction:/);
  assert.equal(rows[0].href, "/crm/opportunities/o1");
  assert.ok(rows[0].confidencePct >= 50);
});

test("predictCrmQuoteExpiry excludes quotes that expired 659 days ago from future risk", function () {
  const asOf = "2026-10-23";
  const rows = predictCrmQuoteExpiry(
    [
      {
        id: "q-old",
        quoteNumber: "Q006077",
        name: "G.A. WEST",
        amount: 176,
        status: "Open",
        validUntil: "2025-01-02",
        opportunityName: "stale",
      },
      {
        id: "q-soon",
        quoteNumber: "Q-NEW",
        name: "Panel",
        amount: 4000,
        status: "Open",
        validUntil: "2026-10-30",
        opportunityId: "o1",
        opportunityName: "Panel",
      },
    ],
    asOf
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].subject && rows[0].subject.key, "q-soon");
  assert.equal(rows[0].typeLabel, "Quote expiry risk");
  assert.doesNotMatch(JSON.stringify(rows), /Q006077|659 days|expired 659/);
});

test("predictCrmQuoteExpiry and predictCrmAccountHold stay on CRM routes", function () {
  const quotes = predictCrmQuoteExpiry(
    [
      {
        id: "q1",
        quoteNumber: "Q-9",
        name: "Forklift",
        amount: 4000,
        status: "Open",
        validUntil: "2026-09-20",
        opportunityId: "o1",
        opportunityName: "Forklift",
      },
      {
        id: "q2",
        quoteNumber: "Q-old",
        status: "lost",
        validUntil: "2026-09-10",
        opportunityId: "o9",
      },
    ],
    TODAY
  );
  assert.equal(quotes.length, 1);
  assert.equal(quotes[0].type, "crm_quote_expiry");
  assert.ok(quotes[0].href.indexOf("/crm/") === 0);

  const holds = predictCrmAccountHold(
    [
      { nteCustomerId: "nte-1", name: "Held Co", accountNumber: "200", creditHold: true, status: "Hold" },
      { nteCustomerId: "nte-2", name: "Clear", creditHold: false },
    ],
    [{ nteCustomerId: "nte-1", stage: "Lead", amount: 15000 }]
  );
  assert.equal(holds.length, 1);
  assert.equal(holds[0].type, "crm_account_hold");
  assert.ok(holds[0].href.indexOf("/crm/accounts/") === 0);
  assert.match(holds[0].forecast, /credit hold/i);
});

test("predictCrmProspectStall and predictCrmContactGap stay CRM-scoped", function () {
  const prospects = predictCrmProspectStall(
    [
      {
        id: "p1",
        companyName: "New Co",
        contactName: "Lee",
        status: "open",
        createdAt: "2026-06-01",
      },
      {
        id: "p2",
        companyName: "Converted",
        status: "converted",
        createdAt: "2026-01-01",
      },
    ],
    TODAY
  );
  assert.equal(prospects.length, 1);
  assert.equal(prospects[0].type, "crm_prospect_stall");
  assert.ok(prospects[0].href.indexOf("/crm/accounts") === 0);

  const gaps = predictCrmContactGap(
    [
      { id: "o1", name: "Deal", stage: "Lead", contactId: "", nteCustomerId: "nte-1", accountName: "Acme" },
      { id: "o2", name: "Covered", stage: "Quote", contactId: "c-ok", nteCustomerId: "nte-2", accountName: "Beta" },
    ],
    [
      { id: "c-ok", name: "Pat", email: "p@x", phone: "555", nteCustomerId: "nte-2" },
      { id: "c-thin", name: "Quiet", email: "", phone: "", nteCustomerId: "nte-1" },
    ]
  );
  assert.ok(gaps.length >= 1);
  assert.equal(gaps[0].type, "crm_contact_gap");
  for (let i = 0; i < gaps.length; i++) {
    assert.ok(gaps[i].href.indexOf("/crm/") === 0, gaps[i].href);
    assert.equal(gaps[i].type.indexOf("churn"), -1);
    assert.equal(gaps[i].type.indexOf("stockout"), -1);
  }
});
