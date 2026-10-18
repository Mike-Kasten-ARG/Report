import test from "node:test";
import assert from "node:assert/strict";
import { nextRunDate, periodDates } from "./period";

test("31st monthly clamp through February and leap years", function () {
  const monthly = { cycle: "monthly" as const, startDate: "2026-01-31", anchorDay: 31 };
  const periods = periodDates(monthly, "2026-03-31");
  assert.deepEqual(periods, [
    { periodStart: "2026-01-31", periodEnd: "2026-02-27" },
    { periodStart: "2026-02-28", periodEnd: "2026-03-30" },
    { periodStart: "2026-03-31", periodEnd: "2026-04-29" },
  ]);

  const leap = periodDates({ cycle: "monthly", startDate: "2024-01-31", anchorDay: 31 }, "2024-03-31");
  assert.deepEqual(leap, [
    { periodStart: "2024-01-31", periodEnd: "2024-02-28" },
    { periodStart: "2024-02-29", periodEnd: "2024-03-30" },
    { periodStart: "2024-03-31", periodEnd: "2024-04-29" },
  ]);
});

test("quarterly from 10/18 gives 10/18, 1/18, and 4/18", function () {
  const quarterly = { cycle: "quarterly" as const, startDate: "2026-10-18", anchorDay: 18 };
  const periods = periodDates(quarterly, "2027-04-18");
  assert.deepEqual(periods, [
    { periodStart: "2026-10-18", periodEnd: "2027-01-17" },
    { periodStart: "2027-01-18", periodEnd: "2027-04-17" },
    { periodStart: "2027-04-18", periodEnd: "2027-07-17" },
  ]);
  assert.equal(nextRunDate(quarterly, []), "2026-10-18");
  assert.equal(nextRunDate(quarterly, ["2026-10-18"]), "2027-01-18");
  assert.equal(nextRunDate(quarterly, ["2026-10-18", "2027-01-18"]), "2027-04-18");
});

test("periodDates before start is empty", function () {
  assert.deepEqual(periodDates({ cycle: "monthly", startDate: "2026-10-18", anchorDay: 18 }, "2026-10-17"), []);
});
