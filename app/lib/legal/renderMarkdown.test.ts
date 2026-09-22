import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { LEGAL_DOCS } from "./docs";
import { renderLegalMarkdown, rewriteLegalMdLinks, stripCounselDraftHeading } from "./renderMarkdown";

const legalDir = join(process.cwd(), "content/legal");

test("counsel markdown files exist for every pack doc", function () {
  const files = readdirSync(legalDir);
  const sources = readFileSync(join(process.cwd(), "app/lib/legal/markdownSources.ts"), "utf8");
  for (let i = 0; i < LEGAL_DOCS.length; i++) {
    const doc = LEGAL_DOCS[i];
    assert.ok(files.indexOf(doc.file) >= 0, doc.file);
    assert.match(sources, new RegExp("content/legal/" + doc.file.replace(".", "\\.")));
    const src = readFileSync(join(legalDir, doc.file), "utf8");
    assert.match(src, /DRAFT FOR COUNSEL REVIEW/);
    assert.match(src, /info@mcubedbi\.net/);
    assert.doesNotMatch(src, /mike@nipseytech\.com/);
    assert.match(src, /AskMike\.AI/);
  }
});

test("rewrites counsel .md filenames to public /legal routes", function () {
  const src =
    "See [DPA](DPA.md) and `SUBPROCESSORS.md` plus [AI](AI-data-processing-one-pager.md) " +
    "and [certs](certifications-roadmap.md) plus `OPENAI-MAM-CHECKLIST.md` " +
    "and [Privacy](privacy.md) plus [Terms](terms.md).";
  const next = rewriteLegalMdLinks(src);
  assert.match(next, /\]\(\/legal\/dpa\)/);
  assert.match(next, /\]\(\/legal\/subprocessors\)/);
  assert.match(next, /\]\(\/legal\/ai-data\)/);
  assert.match(next, /\]\(\/legal\/certifications\)/);
  assert.match(next, /\]\(\/legal\/openai-mam-checklist\)/);
  assert.match(next, /\]\(\/privacy\)/);
  assert.match(next, /\]\(\/terms\)/);
});

test("privacy and terms pages render counsel markdown", function () {
  const privacy = readFileSync(join(legalDir, "privacy.md"), "utf8");
  const terms = readFileSync(join(legalDir, "terms.md"), "utf8");
  const privacyHtml = renderLegalMarkdown(privacy);
  const termsHtml = renderLegalMarkdown(terms);
  assert.match(privacyHtml, /<h1[^>]*>DRAFT FOR COUNSEL REVIEW/);
  assert.match(termsHtml, /<h1[^>]*>DRAFT FOR COUNSEL REVIEW/);
  assert.match(privacyHtml, /AskMike\.AI, an MCubed company/);
  assert.match(termsHtml, /AskMike\.AI, an MCubed company/);
  assert.match(privacyHtml, /href="\/legal\/dpa"/);
  assert.match(privacyHtml, /href="\/legal\/subprocessors"/);
  assert.match(termsHtml, /href="\/legal\/msa"/);
  assert.doesNotMatch(privacy + terms, /SOC ?2|HIPAA|in progress/i);
});

test("certifications page is a not-pursuing posture, not a SOC 2 program", function () {
  const cert = LEGAL_DOCS.find(function (doc) {
    return doc.slug === "certifications";
  });
  assert.ok(cert);
  assert.equal(cert.file, "certifications-roadmap.md");
  assert.equal(cert.href, "/legal/certifications");
  const src = readFileSync(join(legalDir, cert.file), "utf8");
  assert.match(src, /not obtained/i);
  assert.match(src, /[Nn]ot pursu/);
  assert.match(src, /DPA/);
  assert.match(src, /[Ss]ecurity questionnaire/);
  assert.match(src, /[Ss]ubprocessor/);
  assert.doesNotMatch(src, /Phase [0-3]/);
  assert.doesNotMatch(src, /aspirational program/i);
  assert.doesNotMatch(src, /Timeline:\s*\*\*TBD\*\*/);
  const html = renderLegalMarkdown(src);
  assert.match(html, /href="\/legal\/dpa"/);
  assert.match(html, /href="\/legal\/security"/);
  assert.match(html, /href="\/legal\/subprocessors"/);
});

test("OpenAI MAM checklist is a stub and does not claim MAM enabled", function () {
  const mam = LEGAL_DOCS.find(function (doc) {
    return doc.slug === "openai-mam-checklist";
  });
  assert.ok(mam);
  assert.equal(mam.file, "openai-mam-checklist.md");
  assert.equal(mam.href, "/legal/openai-mam-checklist");
  const src = readFileSync(join(legalDir, mam.file), "utf8");
  assert.match(src, /STUB/);
  assert.match(src, /Do not claim/);
  assert.match(src, /not claimed/i);
  assert.match(src, /\bTBD\b/);
  assert.doesNotMatch(src, /MAM is enabled/i);
  assert.doesNotMatch(src, /currently enabled/i);
});

test("MSA and DPA drafts stay marked for counsel and are not a SOC 2 roadmap", function () {
  const msa = readFileSync(join(legalDir, "msa.md"), "utf8");
  const dpa = readFileSync(join(legalDir, "dpa.md"), "utf8");
  assert.match(msa, /DRAFT FOR COUNSEL REVIEW/);
  assert.match(dpa, /DRAFT FOR COUNSEL REVIEW/);
  assert.doesNotMatch(msa + dpa, /working toward|aspirational program|Phase 1 — SOC 2/i);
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

test("Coder 4 routes load Coder 1 counsel markdown filenames", function () {
  const ai = LEGAL_DOCS.find(function (doc) {
    return doc.slug === "ai-data";
  });
  const security = LEGAL_DOCS.find(function (doc) {
    return doc.slug === "security";
  });
  const subprocessors = LEGAL_DOCS.find(function (doc) {
    return doc.slug === "subprocessors";
  });
  assert.ok(ai && security && subprocessors);
  assert.equal(ai.file, "ai-data-processing-one-pager.md");
  assert.equal(security.file, "security-questionnaire-pack.md");
  assert.equal(subprocessors.file, "subprocessors.md");
  assert.match(readFileSync(join(legalDir, ai.file), "utf8"), /AI Data Processing — One-Pager/);
  assert.match(readFileSync(join(legalDir, security.file), "utf8"), /Vendor Security Questionnaire Pack/);
  assert.match(readFileSync(join(legalDir, subprocessors.file), "utf8"), /Subprocessors List/);
});

test("strips the counsel draft H1 so chrome can own the banner", function () {
  const src = "# DRAFT FOR COUNSEL REVIEW — NOT LEGAL ADVICE — NOT EXECUTED\n\n## Purpose\n";
  assert.equal(stripCounselDraftHeading(src), "## Purpose\n");
});
