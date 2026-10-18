import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { LEGAL_DOCS } from "./docs";
import { LEGAL_EFFECTIVE_DATE } from "./publicPaths";
import { renderLegalMarkdown, stripCounselDraftHeading } from "./renderMarkdown";

const root = process.cwd();
const legalDir = join(root, "content/legal");
const FORBIDDEN_STATUS = /\b(pending|draft)\b/i;
const FORBIDDEN_PLACEHOLDERS = /\bTBD\b|\[Counsel/i;
const FORBIDDEN_DRAFTING =
  /PLACEHOLDER|\bSTUB\b|\[confirm|\(confirm|counsel hardening|for counsel|\[Counsel|\bTBD\b|\bpending\b|\bdraft\b|\b[\w-]+\.md\b/i;
const LEFTOVER_BRACKETS = /\[[^\]\n]{1,200}\]/;
const FORBIDDEN_INTERNAL =
  /do not claim|do not assert|do not conflate|copy\/adapt|unless mike|owner:/i;
const BARE_MIKE = /(?<!Ask )\bMike\b(?!AI|\.tools)/i;

type LegalRoute = {
  route: string;
  title: string;
  file: string | null;
  pageFile: string;
};

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function decodeEntities(value: string): string {
  return String(value || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function stripMarkup(value: string): string {
  return decodeEntities(
    String(value || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .replace(/^>\s+/gm, "")
  );
}

function paragraphsFromTxt(src: string): string[] {
  return String(src || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map(function (line) {
      return line.replace(/\s+/g, " ").trim();
    })
    .filter(Boolean);
}

function paragraphsFromMarkdown(src: string): string[] {
  const lines = String(src || "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let buf: string[] = [];
  function flush() {
    const text = stripMarkup(buf.join(" ")).replace(/\s+/g, " ").trim();
    if (text) out.push(text);
    buf = [];
  }
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      flush();
      continue;
    }
    const list = trimmed.match(/^([-*+]|\d+\.)\s+([\s\S]*)$/);
    const heading = trimmed.match(/^#{1,6}\s+([\s\S]*)$/);
    if (list) {
      flush();
      const item = stripMarkup(list[2]).replace(/\s+/g, " ").trim();
      if (item) out.push(item);
      continue;
    }
    if (heading) {
      flush();
      const item = stripMarkup(heading[1]).replace(/\s+/g, " ").trim();
      if (item) out.push(item);
      continue;
    }
    buf.push(trimmed);
  }
  flush();
  return out;
}

function paragraphsFromHtml(html: string): string[] {
  const withBreaks = String(html || "")
    .replace(/<\/(p|h[1-6]|li|tr|blockquote|div)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n");
  return stripMarkup(withBreaks)
    .split(/\n\s*\n/)
    .map(function (block) {
      return block.replace(/\s+/g, " ").trim();
    })
    .filter(Boolean);
}

function pageFileForSlug(slug: string): string {
  const dedicated = "app/legal/" + slug + "/page.tsx";
  if (existsSync(join(root, dedicated))) return dedicated;
  return "app/legal/[slug]/page.tsx";
}

function legalRoutes(): LegalRoute[] {
  const routes: LegalRoute[] = [
    {
      route: "/privacy",
      title: "Privacy Policy",
      file: "privacy.md",
      pageFile: "app/privacy/page.tsx",
    },
    {
      route: "/terms",
      title: "Terms of Service",
      file: "terms.md",
      pageFile: "app/terms/page.tsx",
    },
    {
      route: "/legal",
      title: "Legal",
      file: null,
      pageFile: "app/legal/page.tsx",
    },
  ];
  for (let i = 0; i < LEGAL_DOCS.length; i++) {
    const doc = LEGAL_DOCS[i];
    routes.push({
      route: doc.href,
      title: doc.title,
      file: doc.file,
      pageFile: pageFileForSlug(doc.slug),
    });
  }
  return routes;
}

function markdownFor(route: LegalRoute): string {
  return route.file ? readFileSync(join(legalDir, route.file), "utf8") : "";
}

function visiblePageText(route: LegalRoute): string {
  const chrome = read("app/components/LegalDocument.tsx").replace(
    /LEGAL_EFFECTIVE_DATE/g,
    LEGAL_EFFECTIVE_DATE
  );
  const page = read(route.pageFile);
  const md = markdownFor(route);
  const html = md ? renderLegalMarkdown(stripCounselDraftHeading(md)) : "";
  const htmlText = stripMarkup(html);
  const indexLinks =
    route.route === "/legal"
      ? LEGAL_DOCS.map(function (doc) {
          return doc.title;
        }).join("\n")
      : "";
  return [LEGAL_EFFECTIVE_DATE, route.title, html, htmlText, indexLinks, chrome, page].join("\n");
}

test("privacy markdown matches the attached policy paragraph by paragraph", function () {
  const fixture = read("content/legal/privacy-policy-2026-10-16.txt");
  const expected = paragraphsFromTxt(fixture);
  const uploadCandidates = [
    join(root, "uploads", "privacy-policy-2026-10-16.txt"),
    join(root, "uploads", "privacy-policy-2026-10-16_a336.txt"),
    "/home/ubuntu/.cursor/projects/workspace/uploads/privacy-policy-2026-10-16.txt",
    "/home/ubuntu/.cursor/projects/workspace/uploads/privacy-policy-2026-10-16_a336.txt",
  ];
  for (let i = 0; i < uploadCandidates.length; i++) {
    const candidate = uploadCandidates[i];
    if (!existsSync(candidate)) continue;
    assert.deepEqual(
      paragraphsFromTxt(readFileSync(candidate, "utf8")),
      expected,
      "repo fixture must match " + candidate
    );
  }
  const source = read("content/legal/privacy.md");
  const fromSource = paragraphsFromMarkdown(source);
  const fromHtml = paragraphsFromHtml(renderLegalMarkdown(source));
  assert.equal(expected.length, 75, "attached extraction should be 75 paragraphs");
  assert.deepEqual(fromSource, expected);
  assert.deepEqual(fromHtml, expected);
});

function stripCssUtilities(src: string) {
  return String(src || "").replace(/placeholder:[^\s"'`]+/gi, " ");
}

function assertNoForbiddenLegalWording(src: string, label: string) {
  const text = stripCssUtilities(src);
  assert.doesNotMatch(text, FORBIDDEN_STATUS, label + " should not render pending/draft legal wording");
  assert.doesNotMatch(
    text,
    FORBIDDEN_PLACEHOLDERS,
    label + " should not render TBD or [Counsel placeholders"
  );
  assert.doesNotMatch(text, FORBIDDEN_DRAFTING, label + " should not render drafting artifacts");
}

function assertNoInternalInstructions(src: string, label: string) {
  const text = stripCssUtilities(src);
  assert.doesNotMatch(
    text,
    FORBIDDEN_INTERNAL,
    label + " should not render internal-instruction lines"
  );
  assert.doesNotMatch(text, BARE_MIKE, label + " should not render a bare Mike person reference");
}

function renderedBody(route: LegalRoute): string {
  const md = markdownFor(route);
  const html = md ? renderLegalMarkdown(stripCounselDraftHeading(md)) : "";
  return html + "\n" + stripMarkup(html);
}

test("every legal route, privacy, terms, and login footer render no drafting artifacts", function () {
  const routes = legalRoutes();
  assert.ok(routes.length >= 10);
  for (let i = 0; i < routes.length; i++) {
    const route = routes[i];
    const visible = visiblePageText(route);
    assertNoForbiddenLegalWording(visible, route.route);
    assert.doesNotMatch(
      renderedBody(route),
      LEFTOVER_BRACKETS,
      route.route + " should not render leftover [bracketed] blanks"
    );
    if (route.route !== "/privacy") {
      assertNoInternalInstructions(visible, route.route);
      assertNoInternalInstructions(renderedBody(route), route.route + " body");
    }
  }
  assertNoForbiddenLegalWording(read("app/components/LegalDocument.tsx"), "LegalDocument");
  assertNoForbiddenLegalWording(read("app/components/AuthScreen.tsx"), "login footer");
  assertNoInternalInstructions(read("app/components/AuthScreen.tsx"), "login footer");
  const mdFiles = readdirSync(legalDir).filter(function (name) {
    return name.endsWith(".md") && name !== "README.md" && name !== "privacy.md";
  });
  for (let i = 0; i < mdFiles.length; i++) {
    const src = readFileSync(join(legalDir, mdFiles[i]), "utf8");
    assertNoForbiddenLegalWording(src, mdFiles[i]);
    assertNoInternalInstructions(src, mdFiles[i]);
    const html = renderLegalMarkdown(stripCounselDraftHeading(src));
    assert.doesNotMatch(html, LEFTOVER_BRACKETS, mdFiles[i] + " HTML leftover brackets");
  }
  assertNoForbiddenLegalWording(
    read("content/legal/privacy.md"),
    "privacy.md"
  );
});

test("every legal page shows the shared effective-date string", function () {
  assert.equal(LEGAL_EFFECTIVE_DATE, "Effective October 16, 2026");
  const chrome = read("app/components/LegalDocument.tsx");
  assert.match(chrome, /LEGAL_EFFECTIVE_DATE/);
  assert.doesNotMatch(chrome, /Effective date:/);
  const routes = legalRoutes();
  for (let i = 0; i < routes.length; i++) {
    const route = routes[i];
    const page = read(route.pageFile);
    assert.match(
      page,
      /LegalDocument|CounselDocPage/,
      route.route + " should use shared legal chrome"
    );
    const visible = visiblePageText(route);
    assert.match(
      visible,
      new RegExp(LEGAL_EFFECTIVE_DATE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
      route.route
    );
  }
});
