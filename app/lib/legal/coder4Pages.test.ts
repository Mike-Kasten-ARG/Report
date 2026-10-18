import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LEGAL_DOCS } from "./docs";
import { LEGAL_CONTACT_EMAIL } from "./publicPaths";
import { renderLegalMarkdown, stripCounselDraftHeading } from "./renderMarkdown";

const root = process.cwd();
const legalDir = join(root, "content/legal");
const CODER4 = [
  { slug: "subprocessors", href: "/legal/subprocessors", file: "subprocessors.md" },
  { slug: "ai-data", href: "/legal/ai-data", file: "ai-data-processing-one-pager.md" },
  { slug: "security", href: "/legal/security", file: "security-questionnaire-pack.md" },
];

function pageSrc(slug: string) {
  return readFileSync(join(root, "app/legal", slug, "page.tsx"), "utf8");
}

function draftFor(item: { file: string }) {
  return readFileSync(join(legalDir, item.file), "utf8");
}

test("Coder 4 routes exist as dedicated public pages", function () {
  for (let i = 0; i < CODER4.length; i++) {
    const item = CODER4[i];
    const doc = LEGAL_DOCS.find(function (row) {
      return row.slug === item.slug;
    });
    assert.ok(doc, item.slug);
    assert.equal(doc && doc.href, item.href);
    assert.equal(doc && doc.file, item.file);
    assert.equal(existsSync(join(root, "app/legal", item.slug, "page.tsx")), true);
    assert.match(pageSrc(item.slug), /CounselDocPage/);
    assert.match(pageSrc(item.slug), new RegExp('"' + item.slug + '"'));
  }
});

test("Coder 4 pages render counsel markdown with the shared legal chrome", function () {
  const chrome = readFileSync(join(root, "app/components/LegalDocument.tsx"), "utf8");
  const page = readFileSync(join(root, "app/legal/CounselDocPage.tsx"), "utf8");
  const sources = readFileSync(join(root, "app/lib/legal/markdownSources.ts"), "utf8");
  assert.doesNotMatch(chrome, /DRAFT FOR COUNSEL REVIEW/);
  assert.match(chrome, /LEGAL_EFFECTIVE_DATE/);
  assert.match(chrome, /LEGAL_CONTACT_EMAIL/);
  assert.match(page, /LegalDocument title=/);
  assert.match(page, /stripCounselDraftHeading/);
  assert.doesNotMatch(chrome + page, /NTE_|ALTER TABLE/);

  for (let i = 0; i < CODER4.length; i++) {
    const item = CODER4[i];
    assert.match(sources, new RegExp("content/legal/" + item.file.replace(".", "\\.")));
    const src = draftFor(item);
    assert.doesNotMatch(src, /DRAFT FOR COUNSEL REVIEW/);
    assert.match(src, /info@mcubedbi\.net/);
    assert.doesNotMatch(src, /mike@nipseytech\.com/);
    const html = renderLegalMarkdown(stripCounselDraftHeading(src));
    assert.doesNotMatch(html, /<h1[^>]*>DRAFT FOR COUNSEL REVIEW/);
    assert.match(html, /<h2/);
  }
  assert.equal(LEGAL_CONTACT_EMAIL, "info@mcubedbi.net");
});

test("Coder 4 drafts do not claim ZDR, MAM, or SOC 2 as current facts", function () {
  const blob = CODER4.map(draftFor).join("\n");
  assert.doesNotMatch(blob, /is SOC 2 certified/i);
  assert.doesNotMatch(blob, /SOC 2 (Type [12] )?(is )?(enabled|complete|certified|obtained)/i);
  assert.doesNotMatch(blob, /ZDR (is )?(enabled|active|on)\b/i);
  assert.doesNotMatch(blob, /MAM (is )?(enabled|active|on)\b/i);
  assert.match(blob, /does not claim/i);
  assert.match(blob, /None claimed/);
  assert.match(blob, /no ZDR\/MAM claim until verified|not claimed until verified/i);
});

test("middleware and Coder 4 pages stay off NTE schema changes", function () {
  const files = [
    "app/legal/subprocessors/page.tsx",
    "app/legal/ai-data/page.tsx",
    "app/legal/security/page.tsx",
    "app/legal/CounselDocPage.tsx",
    "app/lib/legal/markdownSources.ts",
    "app/lib/legal/docs.ts",
    "middleware.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(join(root, files[i]), "utf8");
    assert.doesNotMatch(src, /ALTER TABLE/i);
    assert.doesNotMatch(src, /NTE_/);
  }
});
