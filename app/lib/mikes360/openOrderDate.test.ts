import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { formatDate, pickDisplayDate } from "../format/display";

test("360 open-order dates format Date, ISO, and {value} objects — never [object Object]", function () {
  assert.equal(formatDate("2026-03-04"), "Mar 4, 2026");
  assert.equal(formatDate(new Date("2026-03-04T00:00:00.000Z")), "Mar 4, 2026");
  assert.equal(formatDate({ value: "2026-03-04" }), "Mar 4, 2026");
  assert.equal(formatDate({ value: new Date("2026-03-04T00:00:00.000Z") }), "Mar 4, 2026");
  assert.equal(formatDate({ value: "2026-03-04T00:00:00.000Z" }), "Mar 4, 2026");
  assert.equal(String(formatDate({ value: "2026-03-04" })).indexOf("[object Object]"), -1);
  assert.equal(String(formatDate({ value: new Date("2026-03-04T12:00:00.000Z") })).indexOf("[object Object]"), -1);

  const shell = readFileSync(join(process.cwd(), "app/components/mikes360/shell.tsx"), "utf8");
  assert.match(shell, /formatDate\(value\)/);
  const page = readFileSync(join(process.cwd(), "app/mikes-360/customer/page.tsx"), "utf8");
  assert.match(page, /key: "ordDate"/);
  assert.match(page, /format: "date"/);
});

test("360 open-order DATE formats the live ISO timestamp payload", function () {
  assert.equal(formatDate("2026-10-16T00:00:00.000Z"), "Oct 16, 2026");
  assert.equal(formatDate("2026-10-12"), "Oct 12, 2026");
  assert.equal(formatDate("10/12/2026"), "Oct 12, 2026");
  assert.equal(formatDate("20261012"), "Oct 12, 2026");
  assert.equal(formatDate(20261012), "Oct 12, 2026");
  assert.equal(formatDate(new Date("2026-10-16T00:00:00.000Z")), "Oct 16, 2026");
  const emptyPrimary = { ordDate: "", shipDate: "2026-10-16T00:00:00.000Z", orderNum: "396568" };
  assert.equal(formatDate(pickDisplayDate(emptyPrimary, "ordDate")), "Oct 16, 2026");
  const shell = readFileSync(join(process.cwd(), "app/components/mikes360/shell.tsx"), "utf8");
  assert.match(shell, /pickDisplayDate\(row, col\.key\)/);
  const page = readFileSync(join(process.cwd(), "app/mikes-360/customer/page.tsx"), "utf8");
  assert.match(page, /key: "ordDate"/);
  assert.doesNotMatch(page, /key: "ord_date"/);
});
