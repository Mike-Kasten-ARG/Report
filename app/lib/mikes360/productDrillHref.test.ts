import assert from "node:assert/strict";
import { test } from "node:test";
import { parseYearMonth } from "../parseYearMonth";
import { ytdLytdWindow } from "../years";
import { product360SalesDrillHref } from "./productDrillHref";

const NOW = new Date("2026-10-22T15:00:00Z");

test("product YTD and LYTD cards keep their own date windows", function () {
  const period = ytdLytdWindow(null, null, NOW);
  const filters = { year: null, month: null, salesman: null, branch: null, productLine: null, priceGroup: null };
  const ytdHref = product360SalesDrillHref(filters, "BX122", period.ytdStart, period.ytdEnd);
  const lytdHref = product360SalesDrillHref(filters, "BX122", period.lytdStart, period.lytdEnd);
  assert.equal(ytdHref.indexOf("product=BX122") >= 0, true);
  assert.equal(ytdHref.indexOf("from=" + period.ytdStart) >= 0, true);
  assert.equal(ytdHref.indexOf("to=" + period.ytdEnd) >= 0, true);
  assert.equal(lytdHref.indexOf("from=" + period.lytdStart) >= 0, true);
  assert.equal(lytdHref.indexOf("to=" + period.lytdEnd) >= 0, true);
  assert.notEqual(ytdHref, lytdHref);

  const ytdParsed = parseYearMonth(new Request("http://local" + ytdHref), NOW);
  const lytdParsed = parseYearMonth(new Request("http://local" + lytdHref), NOW);
  assert.equal(ytdParsed.startDate, period.ytdStart);
  assert.equal(ytdParsed.endDate, period.ytdEnd);
  assert.equal(lytdParsed.startDate, period.lytdStart);
  assert.equal(lytdParsed.endDate, period.lytdEnd);
});
