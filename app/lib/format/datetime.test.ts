import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DATETIME_ET_MIN_WIDTH,
  ORDER_NUM_MIN_WIDTH,
  datetimeEtColumnProps,
  formatCellTimestamp,
  formatDateColumn,
  formatDateTimeET,
  looksIsoDateTime,
  orderNumColumnProps,
} from "./datetime";

test("formatDateTimeET prints America/New_York with an ET suffix", function () {
  assert.equal(formatDateTimeET("2026-10-21T19:42:00Z"), "Oct 21, 2026 3:42 PM ET");
  assert.equal(formatDateTimeET("2026-10-21T19:42:00.000Z"), "Oct 21, 2026 3:42 PM ET");
  assert.equal(formatDateTimeET("2026-01-15T20:42:00Z"), "Jan 15, 2026 3:42 PM ET");
  assert.equal(formatDateTimeET("2026-10-21"), "Oct 21, 2026");
  assert.equal(formatDateTimeET(null), "—");
  assert.equal(formatDateTimeET(""), "—");
  assert.equal(formatDateTimeET("2026-10-21T19:42:00Z").indexOf("EDT"), -1);
  assert.equal(formatDateTimeET("2026-01-15T20:42:00Z").indexOf("EST"), -1);
});

test("formatDateTimeET keeps YYYY-MM-DD off the clock and stamps real midnight UTC", function () {
  assert.equal(formatDateTimeET("2026-10-23"), "Oct 23, 2026");
  assert.equal(formatDateTimeET("10/23/2026"), "Oct 23, 2026");
  assert.equal(formatDateTimeET("2026-10-23T00:00:00.000Z"), "Oct 22, 2026 8:00 PM ET");
  assert.equal(formatDateTimeET(new Date("2026-10-23T00:00:00.000Z")), "Oct 22, 2026 8:00 PM ET");
  assert.equal(formatDateTimeET("2026-10-23T19:42:00Z"), "Oct 23, 2026 3:42 PM ET");
  assert.equal(formatDateTimeET("2026-10-23T19:42:00"), "Oct 23, 2026 3:42 PM ET");
  assert.equal(formatDateTimeET("2026-10-23 00:00:00"), "Oct 23, 2026");
  assert.equal(formatDateTimeET("2026-10-23T00:00:00"), "Oct 23, 2026");
  assert.equal(formatCellTimestamp("2026-10-23 00:00:00"), "Oct 23, 2026");
  assert.equal(formatDateTimeET("2026-10-23T19:42:00Z").indexOf("EDT"), -1);
  assert.equal(formatDateColumn("2026-10-23T00:00:00.000Z"), "Oct 23, 2026");
  assert.equal(formatDateColumn(new Date("2026-10-23T00:00:00.000Z")), "Oct 23, 2026");
  assert.equal(formatDateTimeET("2026-10-23T00:00:00.000Z", "—", { column: "date" }), "Oct 23, 2026");
});

test("formatDateTimeET stays on ET across DST edges", function () {
  // 2026-11-01 02:00 EDT → 01:00 EST. 05:30Z is still 1:30 AM EDT.
  assert.equal(formatDateTimeET("2026-11-01T05:30:00Z"), "Nov 1, 2026 1:30 AM ET");
  // After the fall-back, 06:30Z is 1:30 AM EST.
  assert.equal(formatDateTimeET("2026-11-01T06:30:00Z"), "Nov 1, 2026 1:30 AM ET");
  // 2026-03-08 spring-forward: 07:00Z is the missing 2:00 AM hour → 3:00 AM EDT.
  assert.equal(formatDateTimeET("2026-03-08T06:30:00Z"), "Mar 8, 2026 1:30 AM ET");
  assert.equal(formatDateTimeET("2026-03-08T07:30:00Z"), "Mar 8, 2026 3:30 AM ET");
  assert.equal(formatDateTimeET("2026-03-08T00:00:00.000Z"), "Mar 7, 2026 7:00 PM ET");
  assert.equal(formatDateTimeET("2026-11-01T00:00:00.000Z"), "Oct 31, 2026 8:00 PM ET");
  assert.equal(formatDateTimeET(new Date("2026-03-08T00:00:00.000Z")), "Mar 7, 2026 7:00 PM ET");
  assert.equal(formatDateTimeET(new Date("2026-11-01T00:00:00.000Z")), "Oct 31, 2026 8:00 PM ET");
  assert.equal(formatDateColumn("2026-03-08T00:00:00.000Z"), "Mar 8, 2026");
  assert.equal(formatDateColumn("2026-11-01T00:00:00.000Z"), "Nov 1, 2026");
});

test("datetime ET and Order # column props fit the plain labels without wrap", function () {
  const date = datetimeEtColumnProps();
  const order = orderNumColumnProps();
  assert.equal(date.minWidth, DATETIME_ET_MIN_WIDTH);
  assert.equal(order.minWidth, ORDER_NUM_MIN_WIDTH);
  assert.match(date.className, /whitespace-nowrap/);
  assert.match(order.className, /whitespace-nowrap/);
  assert.doesNotMatch(date.className, /truncate/);
  assert.doesNotMatch(order.className, /truncate/);
  const rem = Number(String(DATETIME_ET_MIN_WIDTH).replace(/rem$/, ""));
  assert.ok(rem >= 12, "min width must fit Oct 16, 2026 3:42 PM ET");
  assert.ok(Number(String(ORDER_NUM_MIN_WIDTH).replace(/rem$/, "")) >= 7);
  assert.equal(formatDateTimeET("2026-10-16"), "Oct 16, 2026");
  assert.equal(formatDateTimeET("2026-10-16T19:42:00Z"), "Oct 16, 2026 3:42 PM ET");
});

test("formatCellTimestamp only rewrites ISO / Date-dump clock values", function () {
  assert.equal(formatCellTimestamp("2026-10-21T19:42:00.000Z"), "Oct 21, 2026 3:42 PM ET");
  assert.equal(looksIsoDateTime("2026-10-21T19:42:00.000Z"), true);
  assert.equal(formatCellTimestamp("Acme Electric"), null);
  assert.equal(formatCellTimestamp("2026-10-21"), "Oct 21, 2026");
  assert.equal(formatCellTimestamp("2026-10-23T00:00:00.000Z"), "Oct 22, 2026 8:00 PM ET");
  assert.equal(formatCellTimestamp(new Date("2026-10-23T00:00:00.000Z")), "Oct 22, 2026 8:00 PM ET");
  assert.equal(formatCellTimestamp("Oct 21, 2026"), null);
  const dumped = "Wed Oct 21 2026 19:42:00 GMT+0000 (Coordinated Universal Time)";
  assert.equal(formatCellTimestamp(dumped), "Oct 21, 2026 3:42 PM ET");
});

test("DATE columns stay calendar; untyped 00:00Z stays a timestamp", function () {
  assert.equal(formatDateColumn("2026-10-16"), "Oct 16, 2026");
  assert.equal(formatDateColumn("2026-10-16T00:00:00.000Z"), "Oct 16, 2026");
  assert.equal(formatDateColumn("2026-10-16T04:00:00.000Z"), "Oct 16, 2026");
  assert.equal(formatDateColumn(new Date("2026-10-16T04:00:00.000Z")), "Oct 16, 2026");
  assert.equal(formatDateColumn("2026-01-15T05:00:00.000Z"), "Jan 15, 2026");
  assert.equal(formatDateTimeET("2026-10-16T04:00:00.000Z"), "Oct 16, 2026 12:00 AM ET");
  assert.equal(formatDateTimeET("2026-10-16T19:42:00Z"), "Oct 16, 2026 3:42 PM ET");
});
