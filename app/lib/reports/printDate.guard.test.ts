import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formatDate } from "../format/display";
import { todayLabel, todayStamp } from "./format";

test("saved-report print and mail copy use todayLabel, not raw ISO", function () {
  const layout = readFileSync("app/lib/reports/layout.ts", "utf8");
  const mail = readFileSync("app/lib/reports/sendMail.ts", "utf8");
  const csv = readFileSync("app/lib/reports/exportCsv.ts", "utf8");
  assert.match(layout, /printed " \+ todayLabel\(\)/);
  assert.doesNotMatch(layout, /printed " \+ todayStamp\(\)/);
  assert.match(mail, /const asOfIso = todayStamp\(\)/);
  assert.match(mail, /const asOf = todayLabel\(\)/);
  assert.match(mail, /safeName\(opts\.name\) \+ "-" \+ asOfIso/);
  assert.match(csv, /todayStamp\(\)/);
  assert.equal(todayLabel(new Date("2026-10-23T16:00:00Z")), "Oct 23, 2026");
  assert.equal(todayStamp(new Date("2026-10-23T16:00:00Z")), "2026-10-23");
  assert.equal(formatDate(todayStamp(new Date("2026-10-23T16:00:00Z"))), "Oct 23, 2026");
});

test("briefing and inventory as-of copy go through the shared date helper", function () {
  const brief = readFileSync("app/lib/briefing/compose.ts", "utf8");
  const pdf = readFileSync("app/lib/export/briefPdf.ts", "utf8");
  const inventory = readFileSync("app/lib/loadInventoryDrilldown.ts", "utf8");
  assert.match(brief, /formatDate\(opts\.asOf\)/);
  assert.match(brief, /formatDate\(asOf\)/);
  assert.match(pdf, /formatAsOf\(composed\.asOf\)/);
  assert.match(inventory, /formatAsOf\(stamp/);
});
