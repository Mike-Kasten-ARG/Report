/**
 * America/New_York DATE cases.
 * When TZ is not New York, re-spawn with process.execPath + the local tsx CLI.
 * The DATE assertions themselves skip unless TZ=America/New_York.
 * scripts/run-tests.mjs also has a TZ=America/New_York pass.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { formatCellTimestamp, formatDateColumn, formatDateTimeET } from "./datetime";

const NY = "America/New_York";
const here = fileURLToPath(import.meta.url);
const root = join(dirname(here), "../../..");
const require = createRequire(import.meta.url);

function localTsxCli() {
  return require.resolve("tsx/cli");
}

test("NY timezone harness uses process.execPath and the local tsx CLI", function () {
  const src = require("node:fs").readFileSync(here, "utf8");
  assert.doesNotMatch(src, /spawnSync\(\s*["']npx["']/);
  assert.match(src, /process\.execPath/);
  assert.match(src, /localTsxCli/);
  assert.match(src, /require\.resolve\(["']tsx\/cli["']\)/);
});

if (process.env.TZ !== NY) {
  test("formatDateTimeET NY DATE cases re-run with TZ=America/New_York", function () {
    const result = spawnSync(process.execPath, [localTsxCli(), "--test", here], {
      encoding: "utf8",
      env: Object.assign({}, process.env, { TZ: NY }),
      cwd: root,
    });
    assert.equal(result.status, 0, (result.stdout || "") + (result.stderr || ""));
  });
}

test(
  "DATE column type stays a calendar day in America/New_York; 00:00Z does not",
  { skip: process.env.TZ !== NY },
  function () {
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
  }
);
