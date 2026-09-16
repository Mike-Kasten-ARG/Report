import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contactAllowsMassMail,
  CRM_CONTACT_HYGIENE_JSON_FIELDS,
  hygieneFromRow,
  isContactHygieneParseError,
  parseContactHygienePatch,
  parseContactType,
} from "./contactHygiene";

test("JSON field names for Coder 4 are contactType, isPrimaryEmail, dontSendMassMail", function () {
  assert.equal(CRM_CONTACT_HYGIENE_JSON_FIELDS.contactType, "contactType");
  assert.equal(CRM_CONTACT_HYGIENE_JSON_FIELDS.isPrimaryEmail, "isPrimaryEmail");
  assert.equal(CRM_CONTACT_HYGIENE_JSON_FIELDS.dontSendMassMail, "dontSendMassMail");
});

test("parseContactType normalizes AP/Buyer/Remit/Other and ignores party_type values", function () {
  assert.equal(parseContactType("ap"), "AP");
  assert.equal(parseContactType("Buyer"), "Buyer");
  assert.equal(parseContactType("REMIT"), "Remit");
  assert.equal(parseContactType("other"), "Other");
  assert.equal(parseContactType("vendor"), null);
  assert.equal(parseContactType("customer"), null);
  assert.equal(parseContactType(""), null);
});

test("hygieneFromRow reads snake_case nte_contacts columns", function () {
  assert.deepEqual(
    hygieneFromRow({
      contact_type: "AP",
      is_primary_email: true,
      dont_send_mass_mail: false,
    }),
    { contactType: "AP", isPrimaryEmail: true, dontSendMassMail: false }
  );
  assert.deepEqual(hygieneFromRow({}), {
    contactType: null,
    isPrimaryEmail: null,
    dontSendMassMail: false,
  });
});

test("PATCH parser accepts canonical JSON and snake_case aliases", function () {
  const parsed = parseContactHygienePatch({
    contactType: "Buyer",
    isPrimaryEmail: false,
    dontSendMassMail: true,
  });
  assert.equal(isContactHygieneParseError(parsed), false);
  assert.deepEqual(parsed, {
    contactType: "Buyer",
    isPrimaryEmail: false,
    dontSendMassMail: true,
  });

  const snake = parseContactHygienePatch({
    contact_type: "",
    primaryEmail: true,
    dont_send_mass_mail: false,
  });
  assert.deepEqual(snake, {
    contactType: null,
    isPrimaryEmail: true,
    dontSendMassMail: false,
  });

  const bad = parseContactHygienePatch({ contactType: "vendor" });
  assert.equal(isContactHygieneParseError(bad), true);
  const empty = parseContactHygienePatch({});
  assert.equal(isContactHygieneParseError(empty), true);
});

test("contactAllowsMassMail unlocks Collections later", function () {
  assert.equal(contactAllowsMassMail({ email: "a@b.com", dontSendMassMail: false }), true);
  assert.equal(contactAllowsMassMail({ email: "a@b.com", dontSendMassMail: true }), false);
  assert.equal(contactAllowsMassMail({ email: "", dontSendMassMail: false }), false);
});
