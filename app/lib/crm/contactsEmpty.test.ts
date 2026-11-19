import assert from "node:assert/strict";
import { test } from "node:test";
import { crmContactsHref } from "./accountsRoutes";
import { CRM_GENERIC_SETUP } from "./schemaErrors";
import {
  classifyContactsSourceError,
  contactsEmptyView,
  hasContactListFilters,
} from "./contactsEmpty";
import {
  contactAccountHref,
  crmAccountHref,
  crmContactsByAccountHref,
} from "./routes";

test("Contacts empty copy is honest about source vs filters vs account slot without leaking internals", function () {
  const missing = contactsEmptyView({ error: "CRM_DATABASE_URL is not set" });
  assert.equal(missing.kind, "missing_url");
  assert.equal(missing.tone, "empty");
  assert.match(missing.title, /aren.t connected yet/i);
  assert.match(missing.body, /Nothing was invented/);
  assert.doesNotMatch(missing.title + missing.body, /CRM_DATABASE_URL|public\.nte_|nteCustomerId/);
  assert.doesNotMatch(missing.body, /match these filters/i);

  const wrongDb = contactsEmptyView({
    error: "CRM tables must use CRM_DATABASE_URL, not DATABASE_URL",
  });
  assert.equal(wrongDb.kind, "wrong_database");
  assert.equal(wrongDb.tone, "empty");
  assert.match(wrongDb.body, /CRM book/);
  assert.doesNotMatch(wrongDb.title + wrongDb.body, /CRM_DATABASE_URL|DATABASE_URL|public\.nte_/);
  assert.doesNotMatch(missing.title + missing.body, /Hermes/i);
  assert.doesNotMatch(wrongDb.title + wrongDb.body, /Hermes/i);

  const missingTable = contactsEmptyView({
    error:
      "public.nte_contacts was not found on CRM_DATABASE_URL. Searched: public.nte_contacts. public tables matching %contact%: (none).",
  });
  assert.equal(missingTable.kind, "missing_table");
  assert.match(missingTable.body, /isn.t ready/i);
  assert.doesNotMatch(missingTable.title + missingTable.body, /CRM_DATABASE_URL|public\.nte_/);

  const denied = contactsEmptyView({
    error:
      "TODO(backend): GRANT SELECT, INSERT, UPDATE ON public.nte_contacts to the CRM_DATABASE_URL role (see app/lib/crm/schema.sql). Do not CREATE this Inform table from the app. permission denied for table nte_contacts",
  });
  assert.equal(denied.kind, "permission");
  assert.equal(denied.tone, "error");
  assert.equal(denied.body, CRM_GENERIC_SETUP);
  assert.doesNotMatch(denied.title + denied.body, /TODO\(backend\)|GRANT SELECT|public\.nte_|CRM_DATABASE_URL/);
  assert.doesNotMatch(denied.title + denied.body, /Hermes/i);

  const boom = contactsEmptyView({ error: "relation does not exist" });
  assert.equal(boom.kind, "error");
  assert.equal(boom.tone, "error");
  assert.equal(boom.body, "Could not load contacts.");
  assert.doesNotMatch(boom.body, /relation does not exist/);

  const timeout = contactsEmptyView({ error: "canceling statement due to statement timeout" });
  assert.equal(timeout.body, "Could not load contacts.");
  assert.equal(timeout.body.indexOf("timeout") < 0, true);
  const connection = contactsEmptyView({ error: "could not connect to server" });
  assert.equal(connection.body, "Could not load contacts.");
  assert.equal(connection.body.indexOf("connect") < 0, true);
  const uuid = contactsEmptyView({ error: 'invalid input syntax for type uuid: "zz_sentinel_c"' });
  assert.equal(uuid.body, "Could not load contacts.");
  assert.equal(uuid.body.indexOf("uuid") < 0, true);
  const dup = contactsEmptyView({
    error: 'duplicate key value violates unique constraint "crm_contacts_pkey"',
  });
  assert.equal(dup.body, "Could not load contacts.");
  assert.equal(dup.body.indexOf("duplicate") < 0, true);

  const account = contactsEmptyView({ nteCustomerId: "YB-1001" });
  assert.equal(account.kind, "account_empty");
  assert.match(account.body, /This account has no contacts yet/);
  assert.doesNotMatch(account.body, /nteCustomerId|YB-1001|public\.nte_/);

  const accountFiltered = contactsEmptyView({ nteCustomerId: "YB-1001", name: "Ada" });
  assert.equal(accountFiltered.kind, "account_empty");
  assert.match(accountFiltered.body, /match the current filters/);
  assert.doesNotMatch(accountFiltered.body, /nteCustomerId|public\.nte_/);

  const filtered = contactsEmptyView({ email: "ada@nte.test" });
  assert.equal(filtered.kind, "filtered_empty");
  assert.match(filtered.title, /No matching contacts/);
  assert.doesNotMatch(filtered.body, /public\.nte_/);

  const none = contactsEmptyView({});
  assert.equal(none.kind, "no_rows");
  assert.match(none.body, /nothing to show/i);
  assert.doesNotMatch(none.body, /public\.nte_|zero rows/);
});

test("classifyContactsSourceError does not treat empty lists as source failures", function () {
  assert.equal(classifyContactsSourceError(""), null);
  assert.equal(classifyContactsSourceError("CRM_DATABASE_URL is not set"), "missing_url");
  assert.equal(hasContactListFilters({}), false);
  assert.equal(hasContactListFilters({ name: "Ada" }), true);
  assert.equal(hasContactListFilters({ contactType: "AP" }), true);
});

test("Account → Contacts deep-link and Contacts → Account hrefs stay on nteCustomerId", function () {
  assert.equal(crmContactsByAccountHref("YB-1001"), "/crm/contacts?nteCustomerId=YB-1001");
  assert.equal(crmContactsHref("YB-1001"), crmContactsByAccountHref("YB-1001"));
  assert.equal(crmContactsByAccountHref("Acme / East"), "/crm/contacts?nteCustomerId=Acme%20%2F%20East");
  assert.equal(crmAccountHref("YB-1001"), "/crm/accounts/YB-1001");
  assert.equal(
    contactAccountHref({ nteCustomerId: "YB-1001", accountHref: null }),
    "/crm/accounts/YB-1001"
  );
  assert.equal(
    contactAccountHref({ nteCustomerId: "Acme / East" }),
    "/crm/accounts/Acme%20%2F%20East"
  );
  assert.equal(contactAccountHref({ nteCustomerId: "" }), null);
  assert.equal(
    contactAccountHref({ nteCustomerId: "x", accountHref: "/crm/accounts/x" }),
    "/crm/accounts/x"
  );
});
