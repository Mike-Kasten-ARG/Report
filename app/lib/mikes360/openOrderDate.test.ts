import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { formatDate } from "../format/display";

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
