import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CUSTOMER_EMAIL_XREF_LOADED,
  CUSTOMER_EMAIL_XREF_PATH,
  emptyCustomerEmailXref,
  loadCustomerEmailXref,
  normalizeCustomerEmail,
  resolveCustomerEmail,
} from "./customerEmailXref";

test("normalizeCustomerEmail rejects junk and does not invent addresses", function () {
  assert.equal(normalizeCustomerEmail("Ada@Acme.COM"), "ada@acme.com");
  assert.equal(normalizeCustomerEmail("not-an-email"), null);
  assert.equal(normalizeCustomerEmail("a@b"), null);
  assert.equal(normalizeCustomerEmail(""), null);
});

test("stub xref is not loaded and does not fabricate emails", async function () {
  assert.equal(CUSTOMER_EMAIL_XREF_LOADED, false);
  const loaded = await loadCustomerEmailXref({ tenantId: "t1", customerIds: ["C1", "C2"] });
  assert.equal(loaded.loaded, false);
  assert.deepEqual(loaded.emails, {});
  const resolution = resolveCustomerEmail({ customerId: "C1", xref: loaded });
  assert.equal(resolution.status, "xref_not_loaded");
  assert.equal(resolution.email, null);
  assert.equal(resolution.source, "stub");
  assert.equal(resolution.path, CUSTOMER_EMAIL_XREF_PATH);
  assert.equal(resolution.label, "Xref not loaded");
});

test("loaded xref distinguishes found vs missing without inventing a store", function () {
  const xref = { loaded: true, emails: { C1: "ap@acme.com", C2: null } };
  const found = resolveCustomerEmail({ customerId: "c1", xref: xref });
  assert.equal(found.status, "found");
  assert.equal(found.email, "ap@acme.com");
  assert.equal(found.source, "xref");
  const missing = resolveCustomerEmail({ customerId: "C2", xref: xref });
  assert.equal(missing.status, "missing");
  assert.equal(missing.email, null);
  assert.equal(missing.label, "Missing email");
  const unknown = resolveCustomerEmail({ customerId: "C9", xref: xref });
  assert.equal(unknown.status, "missing");
  assert.deepEqual(emptyCustomerEmailXref(), { loaded: false, emails: {} });
});

test("request-only override is this send only and does not persist", function () {
  const stub = resolveCustomerEmail({
    customerId: "C1",
    xref: emptyCustomerEmailXref(),
    overrideEmail: "  AP@Acme.com ",
  });
  assert.equal(stub.status, "found");
  assert.equal(stub.source, "override");
  assert.equal(stub.email, "ap@acme.com");
  assert.match(stub.label, /this send only/);
  const src = readFileSync(join(process.cwd(), "app/lib/collections/customerEmailXref.ts"), "utf8");
  assert.doesNotMatch(src, /CREATE TABLE/i);
  assert.doesNotMatch(src, /ALTER TABLE/i);
  assert.match(src, /forthcoming Customer→Email xref/i);
});

test("invalid override is blocked and does not invent an address", function () {
  const blocked = resolveCustomerEmail({
    customerId: "C1",
    xref: emptyCustomerEmailXref(),
    invalidOverride: "not-an-email",
  });
  assert.equal(blocked.status, "invalid");
  assert.equal(blocked.email, null);
  assert.match(blocked.label, /invalid/);
});
