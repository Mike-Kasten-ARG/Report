import test from "node:test";
import assert from "node:assert/strict";
import { customer360Href } from "../mikes360/customerHref";
import {
  INTERIM_BROKEN_PTP,
  brokenPtpForCustomer,
  emptyBrokenPtpLookup,
  parseBrokenPtpPayload,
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

test("rankLetterCustomers sorts by score then dollars × band", function () {
  const lookup = emptyBrokenPtpLookup({
    source: "promises",
    defaultCount: 0,
    byCustomer: { hot: 2, cold: 0, mid: 1 },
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
      customer({
        id: "mid",
        name: "Mid Co",
        balance: 2000,
        invoices: [{ bucket: "30-60", daysPastDue: 40 } as any],
      }),
    ],
    lookup
  );
  assert.equal(ranked[0].id, "hot");
  assert.equal(ranked[0].priorityScore, 1000 * 3 * 2);
  assert.equal(ranked[1].id, "mid");
  assert.equal(ranked[1].priorityScore, 2000 * 2 * 1);
  assert.equal(ranked[2].id, "cold");
  assert.equal(ranked[2].priorityScore, 0);
  assert.equal(customer360Href({ customerId: ranked[0].id }), "/mikes-360/customer?customer=hot");
});

test("interim brokenPtp=1 is a neutral multiplier, not fake history", function () {
  assert.equal(INTERIM_BROKEN_PTP, 1);
  const lookup = emptyBrokenPtpLookup();
  assert.equal(lookup.source, "interim");
  assert.equal(brokenPtpForCustomer(lookup, "anyone"), 1);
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
  assert.equal(ranked[0].brokenPtpSource, "interim");
});

test("compareWorklistPriority is stable by name on a tie", function () {
  const cmp = compareWorklistPriority(
    { priorityScore: 10, dollars: 10, agingBand: 1, name: "Beta" },
    { priorityScore: 10, dollars: 10, agingBand: 1, name: "Acme" }
  );
  assert.ok(cmp > 0);
  assert.equal(formatPriorityScore(12500), "12.5K");
});

test("parseBrokenPtpPayload counts Coder 5 broken promises by customerId", function () {
  const counts = parseBrokenPtpPayload(
    {
      promises: [
        { customerId: "C1", broken: true },
        { customerId: "C1", status: "broken" },
        { customerId: "C2", broken: false, status: "open" },
      ],
    },
    false
  );
  assert.equal(counts.C1, 2);
  assert.equal(counts.C2, undefined);
  const alreadyFiltered = parseBrokenPtpPayload(
    { promises: [{ customerId: "C2", status: "open" }, { customer_id: "C2" }] },
    true
  );
  assert.equal(alreadyFiltered.C2, 2);
});
