import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { customerLetterGrade } from "./mikes360/customerBrief";
import {
  DEFAULT_CUSTOMER_SCORE_WEIGHTS,
  pickSelectedCustomerScorecard,
  scoreCustomerPeerBook,
  type CustomerPeerScoreFacts,
} from "./customerScorecard";

function peer(partial: Partial<CustomerPeerScoreFacts> & Pick<CustomerPeerScoreFacts, "cust" | "name">): CustomerPeerScoreFacts {
  return {
    sales: 10000,
    gpPct: 20,
    ytd: 10000,
    lytd: 10000,
    growth: 0,
    growthPct: 0,
    onTimePct: 80,
    paid: 10,
    conversionPct: 50,
    quotes: 10,
    ...partial,
  };
}

const BOOK: CustomerPeerScoreFacts[] = [
  peer({
    cust: "1001",
    name: "Top Co",
    sales: 200000,
    gpPct: 32,
    ytd: 200000,
    lytd: 150000,
    growth: 50000,
    growthPct: 33.3,
    onTimePct: 98,
    conversionPct: 90,
  }),
  peer({
    cust: "1002",
    name: "Mid Co",
    sales: 80000,
    gpPct: 22,
    ytd: 80000,
    lytd: 70000,
    growth: 10000,
    growthPct: 14.3,
    onTimePct: 80,
    conversionPct: 55,
  }),
  peer({
    cust: "4113",
    name: "M.R. Electric",
    sales: 4000,
    gpPct: 8,
    ytd: 4000,
    lytd: 18000,
    growth: -14000,
    growthPct: -77.8,
    onTimePct: 35,
    conversionPct: 12,
  }),
];

test("selected customer score and rank match its full-population scorecard row", function () {
  const book = scoreCustomerPeerBook(BOOK, DEFAULT_CUSTOMER_SCORE_WEIGHTS);
  const picked = pickSelectedCustomerScorecard(book, "4113");
  assert.ok(picked);
  const row = book.byScore.find(function (entry) {
    return entry.cust === "4113";
  });
  assert.ok(row);

  assert.equal(picked.selected.score, row.score);
  assert.equal(picked.selected.cust, row.cust);
  assert.equal(picked.rank, book.byScore.indexOf(row) + 1);
  assert.equal(picked.peers, BOOK.length);
  assert.equal(picked.peers, 3);
  assert.notEqual(picked.peers, 1);
  assert.equal(picked.rank, 3);

  const singleton = scoreCustomerPeerBook(
    BOOK.filter(function (entry) {
      return entry.cust === "4113";
    }),
    DEFAULT_CUSTOMER_SCORE_WEIGHTS
  );
  const filteredFirst = pickSelectedCustomerScorecard(singleton, "4113");
  assert.ok(filteredFirst);
  assert.equal(filteredFirst.peers, 1);
  assert.equal(filteredFirst.rank, 1);
  assert.equal(filteredFirst.selected.score, 100);
  assert.notEqual(picked.selected.score, filteredFirst.selected.score);
  assert.notEqual(customerLetterGrade(picked.selected.score).letter, "A");
  assert.equal(customerLetterGrade(filteredFirst.selected.score).letter, "A");
});

test("Customer 360 scores the selected account against the scorecard peer book", function () {
  const load = readFileSync(join(process.cwd(), "app/lib/mikes360/customer360.ts"), "utf8");
  const route = readFileSync(join(process.cwd(), "app/api/customer-scorecard/route.ts"), "utf8");
  assert.match(load, /scorecardExtra = \{ customer: customer \}/);
  assert.doesNotMatch(load, /single:\s*["']1["']/);
  assert.match(load, /score:\s*selected && selected\.score/);
  assert.match(load, /rank:\s*selected && selected\.rank/);
  assert.match(load, /peers:\s*num\(scorecard\.data && scorecard\.data\.peers\)/);
  assert.match(route, /scoreCustomerPeerBook/);
  assert.match(route, /pickSelectedCustomerScorecard/);
  assert.match(route, /const customerMatch = null/);
  assert.doesNotMatch(route, /singleOnly \? customer/);
  assert.match(route, /demoJson/);
});
