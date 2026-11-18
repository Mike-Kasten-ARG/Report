import test from "node:test";
import assert from "node:assert/strict";
import { duePeriods, nextRunDate, periodDates } from "./period";
import { parseAllowlist } from "./templates";
import { DEFAULT_AR_SEND_ALLOWLIST } from "./types";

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

test("duePeriods is current-only until invoices exist and skips paused months after resume", function () {
  const monthly = { cycle: "monthly" as const, startDate: "2026-01-18", anchorDay: 18 };
  const currentOnly = duePeriods(monthly, "2026-10-18");
  assert.deepEqual(currentOnly, [{ periodStart: "2026-10-18", periodEnd: "2026-11-17" }]);
  assert.deepEqual(duePeriods(monthly, "2026-10-18", { hasInvoices: false }), currentOnly);

  const afterResume = duePeriods(monthly, "2026-10-18", {
    hasInvoices: true,
    resumedAt: "2026-10-18",
    sincePeriodStart: "2026-01-18",
  });
  assert.deepEqual(afterResume, [{ periodStart: "2026-10-18", periodEnd: "2026-11-17" }]);

  const fromLast = duePeriods(monthly, "2026-11-18", {
    hasInvoices: true,
    sincePeriodStart: "2026-10-18",
  });
  assert.deepEqual(fromLast, [
    { periodStart: "2026-10-18", periodEnd: "2026-11-17" },
    { periodStart: "2026-11-18", periodEnd: "2026-12-17" },
  ]);
});

test("parseAllowlist empty raw uses the #396 default send allowlist", function () {
  assert.deepEqual(parseAllowlist(""), [DEFAULT_AR_SEND_ALLOWLIST]);
  assert.deepEqual(parseAllowlist(null), [DEFAULT_AR_SEND_ALLOWLIST]);
  assert.deepEqual(parseAllowlist("qa-one@qa.invalid, qa-two@qa.invalid"), [
    "qa-one@qa.invalid",
    "qa-two@qa.invalid",
  ]);
});
