import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { LEGAL_DOCS } from "./docs";
import { renderLegalMarkdown, rewriteLegalMdLinks } from "./renderMarkdown";

const legalDir = join(process.cwd(), "content/legal");

test("counsel markdown files exist for every pack doc", function () {
  const files = readdirSync(legalDir);
  for (let i = 0; i < LEGAL_DOCS.length; i++) {
    const doc = LEGAL_DOCS[i];
    assert.ok(files.indexOf(doc.file) >= 0, doc.file);
    const src = readFileSync(join(legalDir, doc.file), "utf8");
    assert.match(src, /DRAFT FOR COUNSEL REVIEW/);
    assert.match(src, /mike@nipseytech\.com/);
    assert.match(src, /AskMike\.AI/);
  }
});

test("rewrites counsel .md filenames to public /legal routes", function () {
  const src = "See [DPA](DPA.md) and `SUBPROCESSORS.md` plus [AI](AI-data-processing-one-pager.md).";
  const next = rewriteLegalMdLinks(src);
  assert.match(next, /\]\(\/legal\/dpa\)/);
  assert.match(next, /\]\(\/legal\/subprocessors\)/);
  assert.match(next, /\]\(\/legal\/ai-data\)/);
});

test("renders GFM tables and draft heading to HTML", function () {
  const src = readFileSync(join(legalDir, "subprocessors.md"), "utf8");
  const html = renderLegalMarkdown(src);
  assert.match(html, /<h1[^>]*>DRAFT FOR COUNSEL REVIEW/);
  assert.match(html, /<table>/);
  assert.match(html, /Vercel/);
  assert.match(html, /Neon/);
  assert.match(html, /OpenAI/);
});
