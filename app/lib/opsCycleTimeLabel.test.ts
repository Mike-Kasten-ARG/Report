import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("Cycle Times labels the metric Invoice to ship/post, not Order to ship", function () {
  const page = read("app/operations-dash/cycle-times/page.tsx");
  const help = read("app/lib/help/bi/operationsDash.ts");
  assert.match(page, /Invoice to ship\/post/);
  assert.match(help, /Invoice to ship\/post/);
  assert.doesNotMatch(page, /Order to ship/);
  assert.doesNotMatch(help, /Order to ship/);
  assert.doesNotMatch(help, /order-to-ship/);
});
