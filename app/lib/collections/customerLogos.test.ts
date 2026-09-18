import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CUSTOMER_LOGOS_PATH,
  customerLogoDbSetupError,
  customerLogoPublicJson,
  isVercelBlobLogoUrl,
  mapCustomerLogoRow,
  parseCustomerLogoId,
  parseStoredLogoUrl,
  uniqueCustomerLogoIds,
} from "./customerLogos";
import { parseCustomerLogoPayload } from "./customerLogoClient";
import { prepareHttpsLogoUrl, prepareUploadedLogo } from "./logoUpload";
import { deflateSync } from "zlib";

test("customer logo ids reject blank, unknown, and control characters", function () {
  assert.equal(parseCustomerLogoId("C100"), "C100");
  assert.equal(parseCustomerLogoId(" 1001 "), "1001");
  assert.equal(parseCustomerLogoId(""), null);
  assert.equal(parseCustomerLogoId("unknown"), null);
  assert.equal(parseCustomerLogoId("Unknown"), null);
  assert.equal(parseCustomerLogoId("C1\n2"), null);
  assert.equal(parseCustomerLogoId("x".repeat(81)), null);
  assert.deepEqual(uniqueCustomerLogoIds(["C1", "C1", "", "unknown", "C2"]), ["C1", "C2"]);
});

test("logo URLs accept https and png/jpeg data URLs only", function () {
  assert.equal(parseStoredLogoUrl("https://cdn.example.com/logo.png"), "https://cdn.example.com/logo.png");
  assert.equal(parseStoredLogoUrl("http://cdn.example.com/logo.png"), null);
  assert.equal(parseStoredLogoUrl("javascript:alert(1)"), null);
  assert.equal(parseStoredLogoUrl("data:image/png;base64,aaa"), "data:image/png;base64,aaa");
  assert.equal(parseStoredLogoUrl("data:image/jpeg;base64,/9j/"), "data:image/jpeg;base64,/9j/");
  assert.equal(parseStoredLogoUrl("data:image/gif;base64,aaa"), null);
  assert.equal(parseStoredLogoUrl("data:image/png;base64,"), null);
  assert.equal(isVercelBlobLogoUrl("https://abc.public.blob.vercel-storage.com/logo.png"), true);
  assert.equal(isVercelBlobLogoUrl("https://cdn.example.com/logo.png"), false);
});

test("mapCustomerLogoRow and public JSON stay URL-only", function () {
  const row = mapCustomerLogoRow({
    customer_id: "C9",
    logo_url: "https://cdn.example.com/a.png",
    updated_at: "2026-09-17T00:00:00.000Z",
    updated_by: "mike",
  });
  assert.deepEqual(customerLogoPublicJson(row!), {
    customerId: "C9",
    logoUrl: "https://cdn.example.com/a.png",
    updatedAt: "2026-09-17T00:00:00.000Z",
    updatedBy: "mike",
  });
  assert.equal(mapCustomerLogoRow({ customer_id: "C9", logo_url: "not-a-url" }), null);
});

test("setup error points at owner SQL and GRANT, not CRM", function () {
  const msg = customerLogoDbSetupError(new Error("permission denied for table collection_customer_logos"));
  assert.equal(msg.indexOf("TODO(backend)") === 0, true);
  assert.match(msg, /collection_customer_logos/);
  assert.match(msg, /customer-logos\.sql/);
  assert.doesNotMatch(msg, /Hermes/i);
  assert.doesNotMatch(msg, /CRM_DATABASE_URL/);
});

function tinyPng() {
  const raw = Buffer.from([0, 255, 0, 0]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  function chunk(type: string, data: Buffer) {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 4, "ascii");
    data.copy(out, 8);
    return out;
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("file upload falls back to a data URL when Blob token is unset", async function () {
  const prev = process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  try {
    const prepared = await prepareUploadedLogo({
      tenantId: "t1",
      customerId: "C1",
      bytes: tinyPng(),
    });
    assert.equal(prepared.storedVia, "data-url");
    assert.equal(prepared.contentType, "image/png");
    assert.equal(prepared.logoUrl.indexOf("data:image/png;base64,") === 0, true);
  } finally {
    if (prev == null) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = prev;
  }
});

test("https URL helper rejects data URLs and http", function () {
  const ok = prepareHttpsLogoUrl("https://files.example.com/brand.jpg");
  assert.equal(ok.storedVia, "https-url");
  assert.equal(ok.logoUrl, "https://files.example.com/brand.jpg");
  assert.throws(function () {
    prepareHttpsLogoUrl("data:image/png;base64,aaa");
  }, /https/);
  assert.throws(function () {
    prepareHttpsLogoUrl("http://files.example.com/brand.jpg");
  }, /https/);
});

test("client parser reads { logo } wrapper", function () {
  assert.deepEqual(
    parseCustomerLogoPayload({
      logo: { customerId: "C1", logoUrl: "https://cdn.example.com/x.png", updatedAt: "2026-09-17" },
    }),
    { customerId: "C1", logoUrl: "https://cdn.example.com/x.png", updatedAt: "2026-09-17", updatedBy: null }
  );
  assert.equal(parseCustomerLogoPayload({ ok: true }), null);
});

test("staff upload surfaces live on Collections drawer and CRM account, no Hermes copy", function () {
  const root = process.cwd();
  const drawer = readFileSync(join(root, "app/components/collections/CollectionCustomerDrawer.tsx"), "utf8");
  const uploader = readFileSync(join(root, "app/components/collections/CustomerLogoUploader.tsx"), "utf8");
  const crm = readFileSync(join(root, "app/crm/accounts/[id]/AccountCollectionsBridge.tsx"), "utf8");
  const api = readFileSync(join(root, "app/api/collections/customer-logos/route.ts"), "utf8");
  const pdfRoute = readFileSync(join(root, "app/api/collections/letters/pdf/route.ts"), "utf8");
  assert.match(drawer, /CustomerLogoUploader/);
  assert.match(crm, /CustomerLogoUploader/);
  assert.match(uploader, /Customer logo/);
  assert.match(uploader, /company letterhead/);
  assert.doesNotMatch(uploader, /Hermes/i);
  assert.doesNotMatch(drawer, /Hermes/i);
  assert.doesNotMatch(crm, /Hermes/i);
  assert.match(api, /requireCollectionsTenant/);
  assert.match(pdfRoute, /loadLetterPdfLogos/);
  assert.equal(CUSTOMER_LOGOS_PATH, "/api/collections/customer-logos");
});

test("owner SQL is probe-friendly URL table on DATABASE_URL", function () {
  const sql = readFileSync(join(process.cwd(), "app/lib/collections/customer-logos.sql"), "utf8");
  const owner = readFileSync(join(process.cwd(), "app/lib/collections/owner-setup.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.collection_customer_logos/);
  assert.match(sql, /logo_url text NOT NULL/);
  assert.doesNotMatch(sql, /logo_bytes|bytea/i);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE/);
  assert.match(sql, /Do NOT run against CRM_DATABASE_URL/);
  assert.match(owner, /collection_customer_logos/);
  assert.match(owner, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.collection_customer_logos/);
});

test("ensure schema probes SELECT before CREATE", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/collections/customerLogos.ts"), "utf8");
  assert.match(src, /collectionsTablesReadable/);
  assert.match(src, /SELECT 1 FROM public\.collection_customer_logos LIMIT 0/);
  assert.match(src, /CREATE TABLE IF NOT EXISTS public\.collection_customer_logos/);
});
