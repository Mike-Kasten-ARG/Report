import assert from "node:assert/strict";
import { test } from "node:test";
import { crmContactsHref } from "./accountsRoutes";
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

test("Contacts empty copy is honest about CRM_DATABASE_URL vs filters vs account slot", function () {
  const missing = contactsEmptyView({ error: "CRM_DATABASE_URL is not set" });
  assert.equal(missing.kind, "missing_url");
  assert.equal(missing.tone, "empty");
  assert.match(missing.title, /CRM_DATABASE_URL is not set/);
  assert.match(missing.body, /public\.nte_contacts/);
  assert.doesNotMatch(missing.body, /match these filters/i);

  const wrongDb = contactsEmptyView({
    error: "CRM tables must use CRM_DATABASE_URL, not DATABASE_URL",
  });
  assert.equal(wrongDb.kind, "wrong_database");
  assert.equal(wrongDb.tone, "empty");
  assert.match(wrongDb.body, /CRM_DATABASE_URL/);
  assert.doesNotMatch(missing.title + missing.body, /Hermes/i);
  assert.doesNotMatch(wrongDb.title + wrongDb.body, /Hermes/i);

  const missingTable = contactsEmptyView({
    error:
      "public.nte_contacts was not found on CRM_DATABASE_URL. Searched: public.nte_contacts. public tables matching %contact%: (none).",
  });
  assert.equal(missingTable.kind, "missing_table");
  assert.match(missingTable.body, /was not found on CRM_DATABASE_URL/);

  const denied = contactsEmptyView({
    error:
      "TODO(backend): GRANT SELECT, INSERT, UPDATE ON public.nte_contacts to the CRM_DATABASE_URL role (see app/lib/crm/schema.sql). Do not CREATE this Inform table from the app. permission denied for table nte_contacts",
  });
  assert.equal(denied.kind, "permission");
  assert.equal(denied.tone, "error");
  assert.match(denied.body, /TODO\(backend\)/);
  assert.doesNotMatch(denied.title + denied.body, /Hermes/i);

  const boom = contactsEmptyView({ error: "relation does not exist" });
  assert.equal(boom.kind, "error");
  assert.equal(boom.tone, "error");

  const account = contactsEmptyView({ nteCustomerId: "YB-1001" });
  assert.equal(account.kind, "account_empty");
  assert.match(account.body, /nteCustomerId YB-1001/);
  assert.doesNotMatch(account.body, /match these filters/i);

  const accountFiltered = contactsEmptyView({ nteCustomerId: "YB-1001", name: "Ada" });
  assert.equal(accountFiltered.kind, "account_empty");
  assert.match(accountFiltered.body, /also match the current filters/);

  const filtered = contactsEmptyView({ email: "ada@nte.test" });
  assert.equal(filtered.kind, "filtered_empty");
  assert.match(filtered.title, /No matching contacts/);

  const none = contactsEmptyView({});
  assert.equal(none.kind, "no_rows");
  assert.match(none.body, /zero rows/);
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
