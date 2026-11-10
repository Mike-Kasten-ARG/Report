import test from "node:test";
import assert from "node:assert/strict";
import { customer360Href } from "../mikes360/customerHref";
import {
  BROKEN_PTP_COUNT_PATH,
  INTERIM_BROKEN_PTP,
  brokenPtpForCustomer,
  emptyBrokenPtpLookup,
  fetchBrokenPtpLookup,
  parseBrokenPtpCountPayload,
} from "./brokenPtp";
import {
  AGING_BAND_MULTIPLIER,
  WORKLIST_PRIORITY_FORMULA,
  agingBandMultiplier,
  compareWorklistPriority,
  formatPriorityScore,
  priorityFormulaLabel,
  rankLetterCustomers,
  worklistScore,
  worstAgingBand,
} from "./worklistPriority";
import type { LetterCustomer } from "./invoiceShape";

function customer(partial: Partial<LetterCustomer> & { id: string; name: string; balance: number }): LetterCustomer {
  return {
    invoiceCount: partial.invoices ? partial.invoices.length : 0,
    invoices: [],
    ...partial,
  };
}

test("formula is dollars × agingBand × (1 + brokenPromiseCount)", function () {
  assert.equal(WORKLIST_PRIORITY_FORMULA, "dollars × agingBand × (1 + brokenPromiseCount)");
  assert.equal(worklistScore({ dollars: 1000, agingBand: 3, brokenPtp: 2 }), 1000 * 3 * 3);
  assert.equal(worklistScore({ dollars: 250, agingBand: 5, brokenPtp: 0 }), 1250);
  assert.equal(worklistScore({ dollars: 999, agingBand: 4, brokenPtp: 0 }), 3996);
  assert.equal(worklistScore({ dollars: -10, agingBand: 5, brokenPtp: 3 }), 0);
});

test("aging band multipliers match the Letters buckets", function () {
  assert.deepEqual(AGING_BAND_MULTIPLIER, {
    current: 1,
    "1-30": 1,
    "30-60": 2,
    "60-90": 3,
    "90-120": 4,
    "120+": 5,
  });
  assert.equal(agingBandMultiplier("current"), 1);
  assert.equal(agingBandMultiplier("0-30"), 1);
  assert.equal(agingBandMultiplier("90-120"), 4);
  assert.equal(agingBandMultiplier("120+"), 5);
  assert.equal(agingBandMultiplier("1-30"), 1);
  assert.equal(agingBandMultiplier("91-150"), 4);
  assert.equal(agingBandMultiplier("150+"), 5);
  assert.equal(agingBandMultiplier("unknown"), 1);
  assert.equal(agingBandMultiplier(""), 1);
});

test("worstAgingBand uses the oldest invoice bucket", function () {
  assert.equal(
    worstAgingBand([
      { bucket: "0-30", daysPastDue: 5 },
      { bucket: "90-120", daysPastDue: 100 },
      { bucket: "30-60", daysPastDue: 40 },
    ]),
    4
  );
  assert.equal(worstAgingBand([]), 1);
  assert.equal(worstAgingBand([{ bucket: "", daysPastDue: 130 }]), 5);
});

test("rankLetterCustomers sorts by $ × aging × (1 + count)", function () {
  const lookup = emptyBrokenPtpLookup({
    source: "coder5",
    defaultCount: 0,
    byCustomer: { hot: 4, cold: 0 },
  });
  const ranked = rankLetterCustomers(
    [
      customer({
        id: "cold",
        name: "Cold Co",
        balance: 1000,
        invoices: [{ bucket: "0-30", daysPastDue: 5 } as any],
      }),
      customer({
        id: "hot",
        name: "Hot Co",
        balance: 1000,
        invoices: [{ bucket: "60-90", daysPastDue: 70 } as any],
      }),
    ],
    lookup
  );
  assert.equal(ranked[0].id, "hot");
  assert.equal(ranked[0].priorityScore, 1000 * 3 * (1 + 4));
  assert.equal(ranked[1].id, "cold");
  assert.equal(ranked[1].priorityScore, 1000 * 1 * (1 + 0));
  assert.equal(customer360Href({ customerId: ranked[0].id }), "/mikes-360/customer?customer=hot");
});

test("missing summary counts as 0 so ranking stays $ × aging", function () {
  assert.equal(INTERIM_BROKEN_PTP, 0);
  const lookup = emptyBrokenPtpLookup();
  assert.equal(brokenPtpForCustomer(lookup, "anyone"), 0);
  const ranked = rankLetterCustomers(
    [
      customer({
        id: "a",
        name: "Acme",
        balance: 10,
        invoices: [{ bucket: "0-30", daysPastDue: 1 } as any],
      }),
      customer({
        id: "b",
        name: "Beta",
        balance: 10,
        invoices: [{ bucket: "120+", daysPastDue: 200 } as any],
      }),
    ],
    lookup
  );
  assert.equal(ranked[0].id, "b");
  assert.equal(ranked[0].priorityScore, 50);
});

test("compareWorklistPriority is stable by name on a tie", function () {
  const cmp = compareWorklistPriority(
    { priorityScore: 10, dollars: 10, agingBand: 1, name: "Beta" },
    { priorityScore: 10, dollars: 10, agingBand: 1, name: "Acme" }
  );
  assert.ok(cmp > 0);
  assert.equal(formatPriorityScore(12500), "12.5K");
});

test("parseBrokenPtpCountPayload reads Coder 5 byCustomerId.brokenPromiseCount", function () {
  const counts = parseBrokenPtpCountPayload({
    field: "followUpAt",
    byCustomerId: {
      C1: { customerId: "C1", brokenPromiseCount: 2, openPromiseCount: 1, pauseChase: false },
      C2: { customerId: "C2", brokenPromiseCount: 0, openPromiseCount: 0, pauseChase: false },
    },
    customers: [{ customerId: "C1", brokenPromiseCount: 2 }],
  });
  assert.equal(counts && counts.C1, 2);
  assert.equal(counts && counts.C2, 0);
  assert.equal(parseBrokenPtpCountPayload({ promises: [{ customerId: "C1", broken: true }] }), null);
});

test("fetchBrokenPtpLookup uses GET /api/collections/promises/summary", async function () {
  assert.equal(BROKEN_PTP_COUNT_PATH, "/api/collections/promises/summary");
  const live = await fetchBrokenPtpLookup(async function (input) {
    assert.equal(String(input), BROKEN_PTP_COUNT_PATH);
    return new Response(
      JSON.stringify({
        customers: [{ customerId: "1001", brokenPromiseCount: 3, openPromiseCount: 0, pauseChase: false }],
        byCustomerId: {
          "1001": { customerId: "1001", brokenPromiseCount: 3, openPromiseCount: 0, pauseChase: false },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  });
  assert.equal(live.source, "coder5");
  assert.equal(live.byCustomer["1001"], 3);

  const missing = await fetchBrokenPtpLookup(async function () {
    return new Response("no", { status: 404 });
  });
  assert.equal(missing.source, "interim");
  assert.equal(missing.defaultCount, 0);
});

test("empty successful summary ranks as live zeros, not 'summary not live'", async function () {
  const lookup = await fetchBrokenPtpLookup(async function () {
    return new Response(JSON.stringify({ customers: [], byCustomerId: {} }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  assert.equal(lookup.source, "coder5");
  const ranked = rankLetterCustomers(
    [
      customer({
        id: "a",
        name: "Acme",
        balance: 10,
        invoices: [{ bucket: "0-30", daysPastDue: 1 } as any],
      }),
      customer({
        id: "b",
        name: "Beta",
        balance: 10,
        invoices: [{ bucket: "120+", daysPastDue: 200 } as any],
      }),
    ],
    lookup
  );
  assert.equal(ranked[0].id, "b");
  assert.equal(ranked[0].brokenPtp, 0);
  assert.equal(ranked[0].brokenPtpSource, "coder5");
  assert.equal(ranked[0].priorityScore, 50);
  assert.equal(
    priorityFormulaLabel({
      dollars: ranked[0].balance,
      agingBand: ranked[0].agingBand,
      brokenPtp: ranked[0].brokenPtp,
      brokenPtpSource: ranked[0].brokenPtpSource,
    }),
    "$10 × band 5 × (1 + 0 broken PTP)"
  );
  assert.equal(
    priorityFormulaLabel({
      dollars: 10,
      agingBand: 5,
      brokenPtp: 0,
      brokenPtpSource: "interim",
    }),
    "$10 × band 5 × (1 + 0 broken PTP) (summary not live; count 0)"
  );
});

test("broken PTP rows feed rankLetterCustomers as (1 + count)", async function () {
  const lookup = await fetchBrokenPtpLookup(async function () {
    return new Response(
      JSON.stringify({
        customers: [
          { customerId: "hot", brokenPromiseCount: 4, openPromiseCount: 0, pauseChase: false },
          { customerId: "cold", brokenPromiseCount: 0, openPromiseCount: 1, pauseChase: true },
        ],
        byCustomerId: {
          hot: { customerId: "hot", brokenPromiseCount: 4, openPromiseCount: 0, pauseChase: false },
          cold: { customerId: "cold", brokenPromiseCount: 0, openPromiseCount: 1, pauseChase: true },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  });
  assert.equal(lookup.source, "coder5");
  const ranked = rankLetterCustomers(
    [
      customer({
        id: "cold",
        name: "Cold Co",
        balance: 1000,
        invoices: [{ bucket: "0-30", daysPastDue: 5 } as any],
      }),
      customer({
        id: "hot",
        name: "Hot Co",
        balance: 1000,
        invoices: [{ bucket: "60-90", daysPastDue: 70 } as any],
      }),
    ],
    lookup
  );
  assert.equal(ranked[0].id, "hot");
  assert.equal(ranked[0].brokenPtp, 4);
  assert.equal(ranked[0].brokenPtpSource, "coder5");
  assert.equal(ranked[0].priorityScore, 1000 * 3 * (1 + 4));
  assert.equal(ranked[1].id, "cold");
  assert.equal(ranked[1].priorityScore, 1000 * 1 * (1 + 0));
  assert.equal(
    priorityFormulaLabel({
      dollars: ranked[0].balance,
      agingBand: ranked[0].agingBand,
      brokenPtp: ranked[0].brokenPtp,
      brokenPtpSource: ranked[0].brokenPtpSource,
    }),
    "$1,000 × band 3 × (1 + 4 broken PTP)"
  );
});
