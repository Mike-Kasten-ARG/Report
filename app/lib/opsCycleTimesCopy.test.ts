import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { OPERATIONS_DASH_ARTICLE } from "./help/bi/operationsDash";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

function articleText() {
  const chunks: string[] = [];
  const sections = OPERATIONS_DASH_ARTICLE.sections || [];
  for (let i = 0; i < sections.length; i++) {
    const blocks = sections[i].blocks || [];
    for (let j = 0; j < blocks.length; j++) {
      const block = blocks[j] as { text?: string; items?: string[] };
      if (block.text) chunks.push(block.text);
      if (Array.isArray(block.items)) chunks.push(block.items.join("\n"));
    }
  }
  return chunks.join("\n");
}

test("Cycle Times KPI is Invoice to ship/post, not Order to ship", function () {
  const page = read("app/operations-dash/cycle-times/page.tsx");
  const help = read("app/lib/help/bi/operationsDash.ts");
  const copy = articleText();
  assert.match(page, /title="Invoice to ship\/post"/);
  assert.doesNotMatch(page, /Order to ship/);
  assert.match(help, /Invoice to ship\/post/);
  assert.match(copy, /Invoice to ship\/post typical days/);
  assert.match(copy, /invoice-to-ship\/post days/);
  assert.doesNotMatch(page + "\n" + help, /Order to ship/);
  assert.doesNotMatch(copy, /order-to-ship/i);
});
