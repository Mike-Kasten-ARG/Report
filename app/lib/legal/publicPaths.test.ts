import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LEGAL_BRAND_NAME,
  LEGAL_COMPANY_FULL,
  LEGAL_COMPANY_LINE,
  LEGAL_CONTACT_EMAIL,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_PRODUCT_NAME,
  PUBLIC_LEGAL_PATHS,
  isPublicLegalPath,
} from "./publicPaths";

const root = process.cwd();

test("canonical legal paths and aliases are public", function () {
  assert.deepEqual(PUBLIC_LEGAL_PATHS.slice(), [
    "/privacy",
    "/privacy-policy",
    "/terms",
    "/terms-of-service",
    "/legal",
  ]);
  assert.equal(isPublicLegalPath("/privacy"), true);
  assert.equal(isPublicLegalPath("/privacy-policy"), true);
  assert.equal(isPublicLegalPath("/terms"), true);
  assert.equal(isPublicLegalPath("/terms-of-service"), true);
  assert.equal(isPublicLegalPath("/legal"), true);
  assert.equal(isPublicLegalPath("/legal/msa"), true);
  assert.equal(isPublicLegalPath("/legal/dpa"), true);
  assert.equal(isPublicLegalPath("/legal/subprocessors"), true);
  assert.equal(isPublicLegalPath("/legal/ai-data"), true);
  assert.equal(isPublicLegalPath("/legal/security"), true);
  assert.equal(isPublicLegalPath("/legal/certifications"), true);
  assert.equal(isPublicLegalPath("/legal/openai-mam-checklist"), true);
  assert.equal(isPublicLegalPath("/privacy?from=login"), true);
  assert.equal(isPublicLegalPath("/login"), false);
  assert.equal(isPublicLegalPath("/"), false);
  assert.equal(isPublicLegalPath("/executive-overview"), false);
});

test("counsel placeholders stay company-safe", function () {
  assert.equal(LEGAL_BRAND_NAME, "AskMike.AI");
  assert.equal(LEGAL_PRODUCT_NAME, "Ask Mike");
  assert.equal(LEGAL_COMPANY_LINE, "an MCubed company");
  assert.equal(LEGAL_COMPANY_FULL, "AskMike.AI, an MCubed company");
  assert.equal(LEGAL_CONTACT_EMAIL, "info@mcubedbi.net");
  assert.equal(LEGAL_EFFECTIVE_DATE, "Effective October 16, 2026");
});

test("middleware allows public legal routes before the login bounce", function () {
  const src = readFileSync(join(root, "middleware.ts"), "utf8");
  assert.match(src, /isPublicLegalPath/);
  assert.match(src, /from "\.\/app\/lib\/legal\/publicPaths"/);
  const bounce = src.indexOf('redirectTo(req, "/login", "?callbackUrl="');
  const allow = src.indexOf("isPublicLegalPath(path)");
  assert.ok(allow >= 0 && bounce > allow, "public legal check must run before the unauthenticated login redirect");
});

test("AppShell keeps legal pages on bare chrome like login", function () {
  const src = readFileSync(join(root, "app/components/AppShell.tsx"), "utf8");
  assert.match(src, /isPublicLegalPath/);
  assert.match(src, /isBareChrome/);
});

test("sign-in chrome has discreet Privacy, Terms, and Legal links only", function () {
  const auth = readFileSync(join(root, "app/components/AuthScreen.tsx"), "utf8");
  const login = readFileSync(join(root, "app/login/page.tsx"), "utf8");
  assert.match(auth, /href="\/privacy"/);
  assert.match(auth, /href="\/terms"/);
  assert.match(auth, /href="\/legal"/);
  assert.match(auth, /text-\[11px\]/);
  assert.match(auth, /text-m-text-muted\/40/);
  assert.match(auth, /aria-label="Legal"/);
  assert.doesNotMatch(auth, /href="\/legal\/msa"/);
  assert.doesNotMatch(auth, /Master Service Agreement|Data Processing Addendum|Subprocessors/);
  assert.doesNotMatch(login, /DRAFT FOR COUNSEL/);
  assert.doesNotMatch(login, /SOC ?2|HIPAA|zero data retention/i);
  assert.doesNotMatch(auth, /SOC ?2|HIPAA/);
});

test("legal pages are published policies, not certification claims", function () {
  const chrome = readFileSync(join(root, "app/components/LegalDocument.tsx"), "utf8");
  const privacy = readFileSync(join(root, "app/privacy/page.tsx"), "utf8");
  const terms = readFileSync(join(root, "app/terms/page.tsx"), "utf8");
  const privacyMd = readFileSync(join(root, "content/legal/privacy.md"), "utf8");
  const termsMd = readFileSync(join(root, "content/legal/terms.md"), "utf8");
  const sources = readFileSync(join(root, "app/lib/legal/markdownSources.ts"), "utf8");
  const aliasPrivacy = readFileSync(join(root, "app/privacy-policy/page.tsx"), "utf8");
  const aliasTerms = readFileSync(join(root, "app/terms-of-service/page.tsx"), "utf8");
  const aliasLegalPrivacy = readFileSync(join(root, "app/legal/privacy/page.tsx"), "utf8");
  assert.doesNotMatch(chrome, /DRAFT FOR COUNSEL REVIEW/);
  assert.match(chrome, /LEGAL_EFFECTIVE_DATE/);
  assert.match(chrome, /LEGAL_COMPANY_FULL/);
  assert.match(chrome, /LEGAL_CONTACT_EMAIL/);
  assert.match(privacy, /legalMarkdownForCanonical\("privacy"\)/);
  assert.match(terms, /legalMarkdownForCanonical\("terms"\)/);
  assert.match(privacy, /title="Privacy Policy"/);
  assert.match(terms, /title="Terms of Service"/);
  assert.match(privacy, /renderLegalMarkdown/);
  assert.match(terms, /renderLegalMarkdown/);
  assert.match(privacy, /stripCounselDraftHeading/);
  assert.match(terms, /stripCounselDraftHeading/);
  assert.match(sources, /content\/legal\/privacy\.md/);
  assert.match(sources, /content\/legal\/terms\.md/);
  assert.doesNotMatch(privacyMd, /DRAFT FOR COUNSEL REVIEW/);
  assert.doesNotMatch(termsMd, /DRAFT FOR COUNSEL REVIEW/);
  assert.match(privacyMd, /M Cubed Business Insights LLC/);
  assert.match(termsMd, /AskMike\.AI, an MCubed company/);
  assert.match(privacyMd, /info@mcubedbi\.net/);
  assert.match(termsMd, /info@mcubedbi\.net/);
  assert.doesNotMatch(privacyMd, /mike@nipseytech\.com/);
  assert.doesNotMatch(termsMd, /mike@nipseytech\.com/);
  assert.ok((privacyMd.match(/^## /gm) || []).length >= 14, "privacy.md should be the full published policy");
  assert.ok((termsMd.match(/^## /gm) || []).length >= 16, "terms.md should be a full terms document");
  assert.doesNotMatch(privacy + terms + privacyMd + termsMd, /lorem ipsum/i);
  assert.doesNotMatch(chrome + privacy + terms + privacyMd + termsMd, /SOC ?2|HIPAA|in progress/i);
  assert.match(aliasPrivacy, /redirect\("\/privacy"\)/);
  assert.match(aliasTerms, /redirect\("\/terms"\)/);
  assert.match(aliasLegalPrivacy, /redirect\("\/privacy"\)/);
  const index = readFileSync(join(root, "app/legal/page.tsx"), "utf8");
  const slugPage = readFileSync(join(root, "app/legal/[slug]/page.tsx"), "utf8");
  assert.match(index, /LEGAL_DOCS/);
  assert.match(index, /href="\/privacy"/);
  assert.match(index, /href="\/terms"/);
  assert.doesNotMatch(index, /doc\.summary/);
  assert.doesNotMatch(index, /SOC ?2|HIPAA|internal checklist|certifications-roadmap/i);
  assert.match(slugPage, /title=\{doc\.title\}/);
  assert.match(slugPage, /legalMarkdownForSlug/);
  const subprocessors = readFileSync(join(root, "app/legal/subprocessors/page.tsx"), "utf8");
  const aiData = readFileSync(join(root, "app/legal/ai-data/page.tsx"), "utf8");
  const security = readFileSync(join(root, "app/legal/security/page.tsx"), "utf8");
  assert.match(subprocessors, /CounselDocPage/);
  assert.match(aiData, /CounselDocPage/);
  assert.match(security, /CounselDocPage/);
});
