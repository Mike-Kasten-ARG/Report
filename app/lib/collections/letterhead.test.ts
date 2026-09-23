import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LETTERHEAD_PATH,
  LETTERHEAD_SQL,
  emptyLetterhead,
  letterheadDbSetupError,
  letterheadPublicJson,
  mapLetterheadRow,
  parseSenderName,
} from "./letterhead";
import { parseLetterheadPayload } from "./letterheadClient";

test("sender name rejects blank, oversized, and control characters", function () {
  assert.equal(parseSenderName("Y&B"), "Y&B");
  assert.equal(parseSenderName("  Y & B Electric  "), "Y & B Electric");
  assert.equal(parseSenderName(""), null);
  assert.equal(parseSenderName("   "), null);
  assert.equal(parseSenderName("Y\nB"), null);
  assert.equal(parseSenderName("x".repeat(121)), null);
});

test("mapLetterheadRow keeps sender without a logo", function () {
  const row = mapLetterheadRow({
    sender_name: "Y&B",
    logo_url: null,
    updated_at: "2026-09-18T00:00:00.000Z",
    updated_by: "mike",
  });
  assert.deepEqual(letterheadPublicJson(row!), {
    senderName: "Y&B",
    logoUrl: null,
    updatedAt: "2026-09-18T00:00:00.000Z",
    updatedBy: "mike",
  });
  assert.equal(mapLetterheadRow({ sender_name: "Y&B", logo_url: "not-a-url" })!.logoUrl, null);
  assert.equal(emptyLetterhead().senderName, "");
});

test("setup error points at owner SQL and GRANT, not CRM or nte_*", function () {
  const msg = letterheadDbSetupError(new Error("permission denied for table collection_letterhead_settings"));
  assert.equal(msg.indexOf("TODO(backend)") === 0, true);
  assert.match(msg, /collection_letterhead_settings/);
  assert.match(msg, /letterhead\.sql/);
  assert.doesNotMatch(msg, /Hermes/i);
  assert.doesNotMatch(msg, /CRM_DATABASE_URL/);
  assert.doesNotMatch(msg, /nte_/i);
});

test("client parser reads { settings } wrapper", function () {
  assert.deepEqual(
    parseLetterheadPayload({
      settings: { senderName: "Y&B", logoUrl: "https://cdn.example.com/x.png", updatedAt: "2026-09-18" },
    }),
    { senderName: "Y&B", logoUrl: "https://cdn.example.com/x.png", updatedAt: "2026-09-18", updatedBy: null }
  );
  assert.deepEqual(parseLetterheadPayload({ ok: true }), {
    senderName: "",
    logoUrl: null,
    updatedAt: null,
    updatedBy: null,
  });
});

test("document settings UI and PDF route are wired, distinct from customer logos", function () {
  const root = process.cwd();
  const page = readFileSync(join(root, "app/collections/letterhead/page.tsx"), "utf8");
  const form = readFileSync(join(root, "app/components/collections/LetterheadSettingsForm.tsx"), "utf8");
  const master = readFileSync(join(root, "app/collections/letter-types/LetterTypeMasterClient.tsx"), "utf8");
  const api = readFileSync(join(root, "app/api/collections/letterhead/route.ts"), "utf8");
  const pdfRoute = readFileSync(join(root, "app/api/collections/letters/pdf/route.ts"), "utf8");
  const uploader = readFileSync(join(root, "app/components/collections/CustomerLogoUploader.tsx"), "utf8");
  assert.match(page, /Document settings/);
  assert.match(form, /Company sending the letter/);
  assert.match(form, /demoMode\s*\?\s*"Legal or trading name printed with the logo\. Required to save\."/);
  assert.match(form, /canToggleDemo \? " Turn Demo off to edit the real sender\." : ""/);
  assert.match(form, /Upload logo/);
  assert.match(form, /Replace logo/);
  assert.match(form, /Remove logo/);
  assert.match(form, /LetterDocumentPreview/);
  assert.doesNotMatch(form, /Hermes/i);
  assert.match(master, /LetterheadSettingsForm/);
  assert.match(api, /requireCollectionsTenant/);
  assert.match(pdfRoute, /loadLetterheadPdfAssets/);
  assert.match(pdfRoute, /senderName/);
  assert.match(uploader, /Customer logo/);
  assert.equal(LETTERHEAD_PATH, "/api/collections/letterhead");
});

test("owner SQL is probe-friendly URL table on DATABASE_URL", function () {
  const sql = readFileSync(join(process.cwd(), LETTERHEAD_SQL), "utf8");
  const owner = readFileSync(join(process.cwd(), "app/lib/collections/owner-setup.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.collection_letterhead_settings/);
  assert.match(sql, /sender_name text NOT NULL/);
  assert.match(sql, /logo_url text/);
  assert.doesNotMatch(sql, /logo_bytes|bytea/i);
  assert.doesNotMatch(sql, /ALTER TABLE public\.nte_/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE/);
  assert.match(sql, /Do NOT run against CRM_DATABASE_URL/);
  assert.match(owner, /collection_letterhead_settings/);
  assert.match(owner, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.collection_letterhead_settings/);
});

test("ensure schema probes SELECT before CREATE and does not touch nte_*", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/collections/letterhead.ts"), "utf8");
  assert.match(src, /collectionsTablesReadable/);
  assert.match(src, /SELECT sender_name, logo_url, updated_at, updated_by FROM public\.collection_letterhead_settings LIMIT 0/);
  assert.match(src, /CREATE TABLE IF NOT EXISTS public\.collection_letterhead_settings/);
  assert.doesNotMatch(src, /nte_/);
});
