/**
 * America/New_York calendar-day cases.
 * When TZ is not New York, re-spawn with process.execPath + the local tsx CLI.
 * The New York assertions themselves skip unless TZ=America/New_York.
 * scripts/run-tests.mjs also has a TZ=America/New_York pass.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { letterBlastPdfFilename } from "./collections/letterBlast";
import { letterPdfFilename } from "./collections/letterPdf";
import { resolveLetterType } from "./collections/letterTypes";
import { todayStamp } from "./reports/format";
import { nyCalendarIso } from "./years";

const NY = "America/New_York";
const here = fileURLToPath(import.meta.url);
const root = join(dirname(here), "../..");
const require = createRequire(import.meta.url);
const inject = join(root, "scripts/inject-live-session-tenant-for-tests.ts");
const ET_EVENING = new Date("2026-10-23T02:30:00.000Z");

function localTsxCli() {
  return require.resolve("tsx/cli");
}

function nytzChildArgs() {
  return [localTsxCli(), "--import", inject, "--test", "--experimental-test-module-mocks", here];
}

test("NY timezone harness uses process.execPath, local tsx, and inject/mock flags", function () {
  const src = readFileSync(here, "utf8");
  assert.doesNotMatch(src, /spawnSync\(\s*["']npx["']/);
  assert.match(src, /process\.execPath/);
  assert.match(src, /localTsxCli/);
  assert.match(src, /require\.resolve\(["']tsx\/cli["']\)/);
  assert.match(src, /--import/);
  assert.match(src, /inject-live-session-tenant-for-tests/);
  assert.match(src, /--experimental-test-module-mocks/);
  const args = nytzChildArgs();
  assert.equal(args[0], localTsxCli());
  assert.equal(args[1], "--import");
  assert.equal(args[2], inject);
  assert.equal(args[3], "--test");
  assert.equal(args[4], "--experimental-test-module-mocks");
  assert.equal(args[5], here);
});

test("Morning Brief and letter blast fallbacks use the ET calendar day helper", function () {
  const compose = readFileSync(join(root, "app/lib/briefing/compose.ts"), "utf8");
  const blast = readFileSync(join(root, "app/lib/collections/letterBlast.ts"), "utf8");
  const mail = readFileSync(join(root, "app/lib/collections/letterBlastMail.ts"), "utf8");
  const pdf = readFileSync(join(root, "app/lib/collections/letterPdf.ts"), "utf8");
  assert.match(compose, /nyCalendarIso\(\)/);
  assert.doesNotMatch(compose, /toISOString\(\)\.slice\(0,\s*10\)/);
  assert.match(blast, /nyCalendarIso\(/);
  assert.doesNotMatch(blast, /toISOString\(\)\.slice\(0,\s*10\)/);
  assert.match(mail, /nyCalendarIso\(\)/);
  assert.doesNotMatch(mail, /toISOString\(\)\.slice\(0,\s*10\)/);
  assert.match(pdf, /nyCalendarIso\(/);
  assert.doesNotMatch(pdf, /toISOString\(\)\.slice\(0,\s*10\)/);
});

test("ET-evening instant is Oct 22 on the New York calendar under the host TZ", function () {
  assert.equal(ET_EVENING.toISOString(), "2026-10-23T02:30:00.000Z");
  assert.equal(ET_EVENING.toISOString().slice(0, 10), "2026-10-23");
  assert.equal(nyCalendarIso(ET_EVENING), "2026-10-22");
  assert.equal(todayStamp(ET_EVENING), "2026-10-22");
  assert.equal(
    letterBlastPdfFilename({ key: "past-due", customerId: "C1", asOf: "", now: ET_EVENING }),
    "collections-past-due-C1-2026-10-22.pdf"
  );
  const type = resolveLetterType("past-due");
  assert.ok(type);
  assert.equal(letterPdfFilename(type, "", ET_EVENING), "collections-past-due-2026-10-22.pdf");
});

if (process.env.TZ !== NY) {
  test("ET calendar day cases re-run with TZ=America/New_York", function () {
    const result = spawnSync(process.execPath, nytzChildArgs(), {
      encoding: "utf8",
      env: Object.assign({}, process.env, { TZ: NY }),
      cwd: root,
    });
    assert.equal(result.status, 0, (result.stdout || "") + (result.stderr || ""));
  });
}

test(
  "ET-evening instant is Oct 22 when the process TZ is America/New_York",
  { skip: process.env.TZ !== NY },
  function () {
    assert.equal(process.env.TZ, NY);
    assert.equal(nyCalendarIso(ET_EVENING), "2026-10-22");
    assert.equal(todayStamp(ET_EVENING), "2026-10-22");
    assert.equal(
      letterBlastPdfFilename({ key: "past-due", customerId: "C1", asOf: "", now: ET_EVENING }),
      "collections-past-due-C1-2026-10-22.pdf"
    );
  }
);
