import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseYearMonth } from "./parseYearMonth";

test("getSql registers the Postgres DATE string parser", function () {
  const src = readFileSync("app/lib/db.ts", "utf8");
  assert.match(src, /registerPgDateParser/);
  assert.match(src, /from ["']\.\/pgDate["']/);
});

function req(qs = "") {
  return new Request("http://local.test/api/kpis" + (qs ? "?" + qs : ""));
}

test("default invoice drill-down range ends on the current NY date, not Dec 31", function () {
  const now = new Date("2026-09-19T16:00:00.000Z");
  const parsed = parseYearMonth(req(), now);
  assert.equal(parsed.startDate, "2024-01-01");
  assert.equal(parsed.endDate, "2026-09-19");
  assert.notEqual(parsed.endDate, "2026-12-31");
});

test("current year without a month still stops at today, not year-end", function () {
  const now = new Date("2026-09-19T16:00:00.000Z");
  const parsed = parseYearMonth(req("year=2026"), now);
  assert.equal(parsed.startDate, "2026-01-01");
  assert.equal(parsed.endDate, "2026-09-19");
});

test("explicit from/to honor YTD over the 3-year default and keep salesman", function () {
  const now = new Date("2026-10-18T16:00:00.000Z");
  const dated = parseYearMonth(req("from=2026-01-01&to=2026-10-18&salesman=CT"), now);
  assert.equal(dated.startDate, "2026-01-01");
  assert.equal(dated.endDate, "2026-10-18");
  assert.equal(dated.salesman, "CT");

  const vsSidebar = parseYearMonth(req("year=2024&month=3&from=2025-01-01&to=2025-10-18"), now);
  assert.equal(vsSidebar.startDate, "2025-01-01");
  assert.equal(vsSidebar.endDate, "2025-10-18");
});

test("current month filter ends today; prior years keep month/year end", function () {
  const now = new Date("2026-09-19T16:00:00.000Z");
  const sept = parseYearMonth(req("year=2026&month=9"), now);
  assert.equal(sept.startDate, "2026-09-01");
  assert.equal(sept.endDate, "2026-09-19");

  const jan = parseYearMonth(req("year=2026&month=1"), now);
  assert.equal(jan.endDate, "2026-01-31");

  const prior = parseYearMonth(req("year=2025"), now);
  assert.equal(prior.endDate, "2025-12-31");
});
