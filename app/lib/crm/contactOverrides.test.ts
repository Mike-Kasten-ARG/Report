import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  applyOverrideToContact,
  CRM_CONTACT_OVERRIDES_SQL,
  CRM_CONTACT_OVERRIDES_TABLE,
  isContactProfileParseError,
  isContactWriteParseError,
  mergeOverrideRow,
  overrideRowIsEmpty,
  parseContactProfilePatch,
  parseContactWritePatch,
} from "./contactOverrides";

const here = dirname(fileURLToPath(import.meta.url));

test("owner SQL creates crm_contact_overrides on BI and never touches NTE_*", function () {
  const sql = readFileSync(join(here, "contactOverrides.sql"), "utf8");
  assert.equal(CRM_CONTACT_OVERRIDES_TABLE, "public.crm_contact_overrides");
  assert.equal(CRM_CONTACT_OVERRIDES_SQL, "app/lib/crm/contactOverrides.sql");
  assert.match(sql, /BI DATABASE_URL/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.crm_contact_overrides/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.crm_contact_overrides/);
  assert.match(sql, /PRIMARY KEY \(tenant_id, contact_id\)/);
  assert.doesNotMatch(sql, /ALTER TABLE public\.nte_/i);
  assert.match(sql, /Do NOT run against CRM_DATABASE_URL/);
  const crmSchema = readFileSync(join(here, "schema.sql"), "utf8");
  assert.doesNotMatch(crmSchema, /crm_contact_overrides/);
});

test("store probes before CREATE and uses getSql / DATABASE_URL", function () {
  const src = readFileSync(join(here, "contactOverrides.ts"), "utf8");
  const probe = src.indexOf("SELECT 1 FROM public.crm_contact_overrides LIMIT 0");
  const create = src.indexOf("CREATE TABLE IF NOT EXISTS public.crm_contact_overrides");
  assert.ok(probe >= 0, "missing probe");
  assert.ok(create >= 0, "missing CREATE");
  assert.ok(probe < create, "must probe before CREATE");
  assert.match(src, /from "\.\.\/db"/);
  assert.match(src, /getSql/);
  assert.doesNotMatch(src, /getCrmSql|CRM_DATABASE_URL/);
  assert.doesNotMatch(src, /ALTER TABLE public\.nte_/i);
});

test("drawer and PATCH wire profile edits to overrides, not NTE columns", function () {
  const drawer = readFileSync(join(here, "../../components/crm/ContactDetailDrawer.tsx"), "utf8");
  const editor = readFileSync(join(here, "../../components/crm/ContactProfileEditor.tsx"), "utf8");
  const route = readFileSync(join(here, "../../api/crm/contacts/[id]/route.ts"), "utf8");
  assert.match(drawer, /ContactProfileEditor/);
  assert.match(editor, /Save details/);
  assert.match(editor, /patchCrmContact/);
  assert.match(route, /parseContactWritePatch/);
  assert.match(route, /updateCrmContact/);
  assert.match(route, /canEditCrmContactDetails/);
  assert.match(route, /demoJson/);
  assert.doesNotMatch(editor, /NTE_/);
});

test("contacts runtime never writes email/phone/title onto nte_contacts", function () {
  const src = readFileSync(join(here, "contacts.ts"), "utf8");
  assert.match(src, /applyContactOverrides/);
  assert.match(src, /upsertContactOverride/);
  assert.match(src, /updateCrmContact/);
  assert.doesNotMatch(src, /quoteIdent\(map\.email\) \+ " = \$"/);
  assert.doesNotMatch(src, /quoteIdent\(map\.phone\) \+ " = \$"/);
  assert.doesNotMatch(src, /quoteIdent\(map\.title\) \+ " = \$"/);
  assert.doesNotMatch(src, /CREATE TABLE/i);
});

test("parseContactProfilePatch accepts email, phone, and jobTitle", function () {
  const parsed = parseContactProfilePatch({
    email: "buyer@acme.test",
    phone: "555-0199",
    jobTitle: "Buyer",
  });
  assert.equal(isContactProfileParseError(parsed), false);
  assert.deepEqual(parsed, {
    email: "buyer@acme.test",
    phone: "555-0199",
    title: "Buyer",
  });

  const cleared = parseContactProfilePatch({ email: null, phone: "", title: "  AP  " });
  assert.deepEqual(cleared, { email: null, phone: "", title: "AP" });

  const bad = parseContactProfilePatch({ email: "not-an-email" });
  assert.equal(isContactProfileParseError(bad), true);
  const empty = parseContactProfilePatch({});
  assert.equal(isContactProfileParseError(empty), true);
});

test("parseContactWritePatch accepts hygiene, profile, or both", function () {
  const both = parseContactWritePatch({
    email: "ap@acme.test",
    contactType: "AP",
  });
  assert.equal(isContactWriteParseError(both), false);
  if (isContactWriteParseError(both)) return;
  assert.equal(both.profile && both.profile.email, "ap@acme.test");
  assert.equal(both.hygiene && both.hygiene.contactType, "AP");

  const profileOnly = parseContactWritePatch({ phone: "404-555-0100", title: "Remit" });
  assert.equal(isContactWriteParseError(profileOnly), false);
  if (!isContactWriteParseError(profileOnly)) {
    assert.ok(profileOnly.profile);
    assert.equal(profileOnly.hygiene, undefined);
  }

  const hygieneOnly = parseContactWritePatch({ dontSendMassMail: true });
  assert.equal(isContactWriteParseError(hygieneOnly), false);
  if (!isContactWriteParseError(hygieneOnly)) {
    assert.equal(hygieneOnly.profile, undefined);
    assert.equal(hygieneOnly.hygiene && hygieneOnly.hygiene.dontSendMassMail, true);
  }

  const none = parseContactWritePatch({ name: "Ada" });
  assert.equal(isContactWriteParseError(none), true);
});

test("overrides win over Inform values and empty merge clears the row", function () {
  const base = {
    id: "c1",
    email: "old@nte.test",
    phone: "555-0100",
    title: "Clerk",
    emailSource: "inform" as const,
    phoneSource: "inform" as const,
    titleSource: "inform" as const,
  };
  const applied = applyOverrideToContact(base, {
    contactId: "c1",
    email: "new@acme.test",
    phone: null,
    title: "Buyer",
  });
  assert.equal(applied.email, "new@acme.test");
  assert.equal(applied.phone, "555-0100");
  assert.equal(applied.title, "Buyer");
  assert.equal(applied.emailSource, "override");
  assert.equal(applied.phoneSource, "inform");
  assert.equal(applied.titleSource, "override");
  assert.equal(applied.id, "c1");

  const merged = mergeOverrideRow(
    { contactId: "c1", email: "keep@acme.test", phone: "1", title: "Buyer" },
    "c1",
    { phone: "", title: "AP" }
  );
  assert.deepEqual(merged, { contactId: "c1", email: "keep@acme.test", phone: null, title: "AP" });
  assert.equal(overrideRowIsEmpty({ contactId: "c1", email: null, phone: null, title: null }), true);
});
