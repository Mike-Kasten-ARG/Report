import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { formatOpsBusinessDate } from "./opsBackorderDate";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("Backorders order dates format ISO, Date, and JS dumps as UTC M/D/YYYY", function () {
  assert.equal(formatOpsBusinessDate("2024-03-05"), "3/5/2024");
  assert.equal(formatOpsBusinessDate("2024-03-05T00:00:00.000Z"), "3/5/2024");
  assert.equal(formatOpsBusinessDate(new Date("2024-03-05T00:00:00.000Z")), "3/5/2024");
  assert.equal(
    formatOpsBusinessDate("Tue Mar 05 2024 00:00:00 GMT+0000 (Coordinated Universal Time)"),
    "3/5/2024"
  );
  assert.equal(formatOpsBusinessDate({ value: "2024-03-05" }), "3/5/2024");
  assert.equal(formatOpsBusinessDate("03/05/2024"), "3/5/2024");
  assert.equal(formatOpsBusinessDate(null), "—");
  assert.equal(formatOpsBusinessDate(""), "—");
  assert.equal(String(formatOpsBusinessDate(new Date("2024-03-05T00:00:00.000Z"))).indexOf("GMT"), -1);
});

test("UTC date-only values do not shift a calendar day", function () {
  assert.equal(formatOpsBusinessDate("2024-03-05T00:00:00.000Z"), "3/5/2024");
  assert.equal(formatOpsBusinessDate("2024-12-31T00:00:00.000Z"), "12/31/2024");
  assert.equal(formatOpsBusinessDate(new Date(Date.UTC(2024, 2, 5))), "3/5/2024");
});

test("Backorders page formats Order date locally and does not import display.ts", function () {
  const page = read("app/operations-dash/backorders/page.tsx");
  assert.match(page, /formatOpsBusinessDate/);
  assert.match(page, /key: "date"/);
  assert.doesNotMatch(page, /from ["'].*format\/display["']/);
  assert.doesNotMatch(page, /Tue Mar 05/);
});
