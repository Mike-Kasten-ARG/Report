import assert from "node:assert/strict";
import { test } from "node:test";
import { parseOpenOrderQuery, parseQuoteQuery } from "./openOrderQuery";
import { parseYearMonth } from "./parseYearMonth";

test("last 3 years keeps the quote date window and leaves open orders unscoped", function () {
  const url = "http://local/api/quotes";
  const quotes = parseQuoteQuery(new Request(url));
  const base = parseYearMonth(new Request(url));
  const orders = parseOpenOrderQuery(new Request("http://local/api/open-orders"));
  assert.equal(quotes.startDate, base.startDate);
  assert.equal(quotes.endDate, base.endDate);
  assert.equal(quotes.startDate < "2015-01-01", false);
  assert.equal(orders.startDate, null);
  assert.equal(orders.endDate, null);
});

test("a selected year still bounds quotes to that year", function () {
  const quotes = parseQuoteQuery(new Request("http://local/api/quotes?year=2026"));
  assert.equal(quotes.startDate, "2026-01-01");
  assert.equal(quotes.startDate > "2014-05-31", true);
});
