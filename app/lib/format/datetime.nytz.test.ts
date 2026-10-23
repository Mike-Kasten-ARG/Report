/**
 * Re-run under TZ=America/New_York. DATE columns use formatDateColumn
 * (column type). A real 00:00:00.000Z timestamptz keeps a clock.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { formatCellTimestamp, formatDateColumn, formatDateTimeET } from "./datetime";

const NY = "America/New_York";
const here = fileURLToPath(import.meta.url);
const root = join(dirname(here), "../../..");

if (process.env.TZ !== NY) {
  test("formatDateTimeET NY DATE cases re-run with TZ=America/New_York", function () {
    const result = spawnSync(
      "npx",
      ["--yes", "tsx@4.19.2", "--test", here],
      {
        encoding: "utf8",
        env: Object.assign({}, process.env, { TZ: NY }),
        cwd: root,
      }
    );
    assert.equal(result.status, 0, (result.stdout || "") + (result.stderr || ""));
  });
} else {
  test("DATE column type stays a calendar day in America/New_York; 00:00Z does not", function () {
    assert.equal(process.env.TZ, NY);
    const orderDate = new Date(2026, 9, 16);
    assert.equal(orderDate.getHours(), 0);
    assert.ok(orderDate.getUTCHours() === 4 || orderDate.getUTCHours() === 5);
    assert.equal(formatDateColumn(orderDate), "Oct 16, 2026");
    assert.equal(formatDateColumn("2026-10-16"), "Oct 16, 2026");
    assert.equal(formatDateTimeET("2026-10-23T00:00:00.000Z"), "Oct 22, 2026 8:00 PM ET");
    assert.equal(formatCellTimestamp("2026-10-23T00:00:00.000Z"), "Oct 22, 2026 8:00 PM ET");
    assert.equal(formatDateColumn("2026-10-23T00:00:00.000Z"), "Oct 23, 2026");

    const spring = new Date(2026, 2, 8);
    const fall = new Date(2026, 10, 1);
    assert.equal(formatDateColumn(spring), "Mar 8, 2026");
    assert.equal(formatDateColumn(fall), "Nov 1, 2026");
    assert.equal(formatDateColumn(new Date("2026-10-16T04:00:00.000Z")), "Oct 16, 2026");
    assert.equal(formatDateColumn(new Date("2026-01-15T05:00:00.000Z")), "Jan 15, 2026");
    assert.equal(formatDateTimeET("2026-10-16T19:42:00Z"), "Oct 16, 2026 3:42 PM ET");
  });
}
