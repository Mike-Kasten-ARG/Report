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

test("formula is dollars × agingBand × brokenPtpCount", function () {
  assert.equal(WORKLIST_PRIORITY_FORMULA, "dollars × agingBand × brokenPtpCount");
  assert.equal(worklistScore({ dollars: 1000, agingBand: 3, brokenPtp: 2 }), 6000);
  assert.equal(worklistScore({ dollars: 250, agingBand: 5, brokenPtp: 1 }), 1250);
  assert.equal(worklistScore({ dollars: 999, agingBand: 4, brokenPtp: 0 }), 0);
  assert.equal(worklistScore({ dollars: -10, agingBand: 5, brokenPtp: 3 }), 0);
});

test("aging band multipliers match the five Letters buckets", function () {
  assert.deepEqual(AGING_BAND_MULTIPLIER, {
    "0-30": 1,
    "30-60": 2,
    "60-90": 3,
    "90-120": 4,
    "120+": 5,
  });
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

test("rankLetterCustomers sorts by $ × aging band when PTP is interim ×1", function () {
  const lookup = emptyBrokenPtpLookup();
  const ranked = rankLetterCustomers(
    [
      customer({
        id: "small-old",
        name: "Small Old",
        balance: 1000,
        invoices: [{ bucket: "120+", daysPastDue: 200 } as any],
      }),
      customer({
        id: "big-new",
        name: "Big New",
        balance: 4000,
        invoices: [{ bucket: "0-30", daysPastDue: 5 } as any],
      }),
      customer({
        id: "mid",
        name: "Mid",
        balance: 2000,
        invoices: [{ bucket: "60-90", daysPastDue: 70 } as any],
      }),
    ],
    lookup
  );
  assert.equal(ranked[0].id, "mid");
  assert.equal(ranked[0].priorityScore, 2000 * 3 * 1);
  assert.equal(ranked[1].id, "small-old");
  assert.equal(ranked[1].priorityScore, 1000 * 5 * 1);
  assert.equal(ranked[2].id, "big-new");
  assert.equal(ranked[2].priorityScore, 4000 * 1 * 1);
  assert.equal(customer360Href({ customerId: ranked[0].id }), "/mikes-360/customer?customer=mid");
});

test("published brokenPtpCount multiplies when Coder 5 map is present", function () {
  const lookup = emptyBrokenPtpLookup({
    source: "coder5",
    defaultCount: INTERIM_BROKEN_PTP,
    byCustomer: { hot: 2, mid: 1 },
  });
  const ranked = rankLetterCustomers(
    [
      customer({
        id: "cold",
        name: "Cold Co",
        balance: 50000,
        invoices: [{ bucket: "120+", daysPastDue: 200 } as any],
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
  assert.equal(ranked[0].id, "cold");
  assert.equal(ranked[0].priorityScore, 50000 * 5 * 1);
  assert.equal(ranked[1].id, "hot");
  assert.equal(ranked[1].priorityScore, 1000 * 3 * 2);
});

test("interim brokenPtp=1 skips multiply and does not invent history", function () {
  assert.equal(INTERIM_BROKEN_PTP, 1);
  assert.equal(BROKEN_PTP_COUNT_PATH, null);
  const lookup = emptyBrokenPtpLookup();
  assert.equal(lookup.source, "interim");
  assert.equal(brokenPtpForCustomer(lookup, "anyone"), 1);
});

test("compareWorklistPriority is stable by name on a tie", function () {
  const cmp = compareWorklistPriority(
    { priorityScore: 10, dollars: 10, agingBand: 1, name: "Beta" },
    { priorityScore: 10, dollars: 10, agingBand: 1, name: "Acme" }
  );
  assert.ok(cmp > 0);
  assert.equal(formatPriorityScore(12500), "12.5K");
});

test("parseBrokenPtpCountPayload reads explicit counts only — never promise row length", function () {
  assert.deepEqual(parseBrokenPtpCountPayload({ brokenPtpCount: { C1: 2, C2: 0 } }), { C1: 2, C2: 0 });
  assert.deepEqual(parseBrokenPtpCountPayload({ counts: { A: 4 } }), { A: 4 });
  assert.deepEqual(
    parseBrokenPtpCountPayload({
      customers: [
        { id: "X", brokenPtpCount: 3 },
        { customerId: "Y", brokenPromiseCount: 1 },
        { id: "Z" },
      ],
    }),
    { X: 3, Y: 1 }
  );
  assert.equal(
    parseBrokenPtpCountPayload({
      promises: [
        { customerId: "C1", broken: true },
        { customerId: "C1", status: "broken" },
      ],
    }),
    null
  );
  assert.equal(parseBrokenPtpCountPayload({ brokenPromises: [{}, {}] }), null);
});

test("fetchBrokenPtpLookup does not hit the network until Coder 5 publishes a path", async function () {
  const calls: string[] = [];
  const lookup = await fetchBrokenPtpLookup(async function (input) {
    calls.push(String(input));
    return new Response("no", { status: 404 });
  });
  assert.equal(lookup.source, "interim");
  assert.equal(lookup.defaultCount, 1);
  assert.equal(calls.length, 0);
});
