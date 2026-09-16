import assert from "node:assert/strict";
import { test } from "node:test";
import { shapeContact } from "./contacts";
import {
  CRM_CONTACTS_B3_FIELDS,
  contactDisplayName,
  decodeCompositeContactId,
  encodeCompositeContactId,
  likePattern,
  mapContactColumns,
  parseContactFilters,
  pickContactsMasterTable,
  quoteIdent,
  quoteRelation,
} from "./contactsSource";
import { crmContactsDatabaseUrlFromEnv } from "./contactsDb";
import { crmAccountHref, crmContactDetailHref, crmContactsApiHref, crmContactsByAccountHref } from "./routes";

test("pickContactsMasterTable prefers public.nte_contacts over master/crm names", function () {
  const picked = pickContactsMasterTable([
    { schema: "public", name: "crm_contacts", type: "BASE TABLE" },
    { schema: "public", name: "NTE_CONTACTS_MASTER", type: "BASE TABLE" },
    { schema: "public", name: "nte_contacts", type: "BASE TABLE" },
  ]);
  assert.equal(picked && picked.name, "nte_contacts");
});

test("pickContactsMasterTable ignores crm_contacts when nte_contacts is absent", function () {
  assert.equal(
    pickContactsMasterTable([{ schema: "public", name: "crm_contacts", type: "BASE TABLE" }]),
    null
  );
  const fallback = pickContactsMasterTable([
    { schema: "public", name: "crm_contacts", type: "BASE TABLE" },
    { schema: "public", name: "NTE_CONTACTS_MASTER", type: "BASE TABLE" },
  ]);
  assert.equal(fallback && fallback.name, "NTE_CONTACTS_MASTER");
});

test("quoteIdent rejects unsafe SQL identifiers", function () {
  assert.equal(quoteIdent("nte_contacts"), '"nte_contacts"');
  assert.equal(quoteIdent("NTE_CONTACTS"), '"NTE_CONTACTS"');
  assert.equal(quoteRelation("public", "nte_contacts"), '"public"."nte_contacts"');
  assert.throws(function () {
    quoteIdent('nte"; DROP TABLE');
  });
});

test("B3 hooks map contact_type, primary_email, dont_send_mass_mail without blocking B2", function () {
  assert.deepEqual(CRM_CONTACTS_B3_FIELDS, ["contactType", "primaryEmail", "dontSendMassMail"]);
  const mapped = mapContactColumns([
    { name: "party_type" },
    { name: "contact_type" },
    { name: "email" },
    { name: "primary_email" },
    { name: "dont_send_mass_mail" },
    { name: "nte_customer_id" },
  ]);
  assert.equal(mapped.partyType, "party_type");
  assert.equal(mapped.contactType, "contact_type");
  assert.equal(mapped.email, "email");
  assert.equal(mapped.primaryEmail, "primary_email");
  assert.equal(mapped.dontSendMassMail, "dont_send_mass_mail");
  const missing = mapContactColumns([{ name: "party_type" }, { name: "email" }, { name: "nte_customer_id" }]);
  assert.equal(missing.contactType, undefined);
  assert.equal(missing.primaryEmail, undefined);
  assert.equal(missing.dontSendMassMail, undefined);
});

test("mapContactColumns accepts Inform / Hermes naming", function () {
  const map = mapContactColumns([
    { name: "PARTY_TYPE" },
    { name: "FIRST_NAME" },
    { name: "LAST_NAME" },
    { name: "EMAIL" },
    { name: "PHONE" },
    { name: "NTE_CUSTOMER_ID" },
    { name: "INFORM_CUSTOMER_ID" },
    { name: "TITLE" },
    { name: "CONTACT_ID" },
  ]);
  assert.equal(map.partyType, "PARTY_TYPE");
  assert.equal(map.firstName, "FIRST_NAME");
  assert.equal(map.lastName, "LAST_NAME");
  assert.equal(map.email, "EMAIL");
  assert.equal(map.phone, "PHONE");
  assert.equal(map.nteCustomerId, "NTE_CUSTOMER_ID");
  assert.equal(map.informCustomerId, "INFORM_CUSTOMER_ID");
  assert.equal(map.title, "TITLE");
  assert.equal(map.id, "CONTACT_ID");
});

test("mapContactColumns prefers nte_customer_id over generic customer_id", function () {
  const map = mapContactColumns([{ name: "customer_id" }, { name: "nte_customer_id" }]);
  assert.equal(map.nteCustomerId, "nte_customer_id");
});

test("contact display name falls back first/last then email", function () {
  assert.equal(contactDisplayName({ name: "Ada Lovelace" }), "Ada Lovelace");
  assert.equal(contactDisplayName({ firstName: "Ada", lastName: "Lovelace" }), "Ada Lovelace");
  assert.equal(contactDisplayName({ email: "ada@nte.test" }), "ada@nte.test");
});

test("composite contact ids round-trip", function () {
  const id = encodeCompositeContactId(["C1", "a@b.com", "Ada"]);
  assert.equal(decodeCompositeContactId(id)?.join("|"), "C1|a@b.com|Ada");
  assert.equal(decodeCompositeContactId("nope"), null);
});

test("shapeContact builds account deep link from nte_customer_id", function () {
  const contact = shapeContact(
    {
      PARTY_TYPE: "Person",
      FIRST_NAME: "Ada",
      LAST_NAME: "Lovelace",
      EMAIL: "ada@nte.test",
      PHONE: "555-0100",
      NTE_CUSTOMER_ID: "YB-1001",
    },
    mapContactColumns([
      { name: "PARTY_TYPE" },
      { name: "FIRST_NAME" },
      { name: "LAST_NAME" },
      { name: "EMAIL" },
      { name: "PHONE" },
      { name: "NTE_CUSTOMER_ID" },
    ])
  );
  assert.equal(contact.name, "Ada Lovelace");
  assert.equal(contact.partyType, "Person");
  assert.equal(contact.contactType, "");
  assert.equal(contact.email, "ada@nte.test");
  assert.equal(contact.primaryEmail, "ada@nte.test");
  assert.equal(contact.dontSendMassMail, "");
  assert.equal(contact.nteCustomerId, "YB-1001");
  assert.equal(contact.accountHref, "/crm/accounts/YB-1001");
});

test("CRM_DATABASE_URL is required and must not equal BI DATABASE_URL", function () {
  assert.throws(function () {
    crmContactsDatabaseUrlFromEnv({});
  }, /CRM_DATABASE_URL is not set/);
  assert.throws(function () {
    crmContactsDatabaseUrlFromEnv({
      CRM_DATABASE_URL: "postgresql://crm",
      DATABASE_URL: "postgresql://crm",
    });
  }, /not DATABASE_URL/);
  assert.equal(
    crmContactsDatabaseUrlFromEnv({
      CRM_DATABASE_URL: "postgresql://crm",
      DATABASE_URL: "postgresql://bi",
    }),
    "postgresql://crm"
  );
});

test("account and contact routes stay on Coder 3 / Coder 4 contracts", function () {
  assert.equal(crmAccountHref("1001"), "/crm/accounts/1001");
  assert.equal(crmAccountHref("Acme / East"), "/crm/accounts/Acme%20%2F%20East");
  assert.equal(crmAccountHref("  "), null);
  assert.equal(crmContactDetailHref("c1"), "/crm/contacts?id=c1");
  assert.equal(crmContactsByAccountHref("YB-1001"), "/crm/contacts?nteCustomerId=YB-1001");
  assert.equal(crmContactsApiHref("c1"), "/api/crm/contacts/c1");
});

test("parseContactFilters reads party_type, name, email", function () {
  const filters = parseContactFilters(
    new URLSearchParams(
      "party_type=Person&name=Ada&email=ada@nte.test&nteCustomerId=YB-1001&page=2&pageSize=25"
    )
  );
  assert.equal(filters.partyType, "Person");
  assert.equal(filters.name, "Ada");
  assert.equal(filters.email, "ada@nte.test");
  assert.equal(filters.nteCustomerId, "YB-1001");
  assert.equal(filters.page, 2);
  assert.equal(filters.pageSize, 25);
  assert.equal(likePattern("a%b"), "%a\\%b%");
});
