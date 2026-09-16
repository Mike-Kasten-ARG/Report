import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_ACCOUNTS_HREF,
  CRM_CONTACTS_HREF,
  CRM_HOME_HREF,
  CRM_NAV,
  crmNavActive,
} from "./nav";

test("CRM shell nav is Accounts | Contacts", function () {
  assert.deepEqual(CRM_NAV, [
    { id: "accounts", name: "Accounts", path: "/crm/accounts" },
    { id: "contacts", name: "Contacts", path: "/crm/contacts" },
  ]);
  assert.equal(CRM_HOME_HREF, "/crm/accounts");
  assert.equal(CRM_ACCOUNTS_HREF, "/crm/accounts");
  assert.equal(CRM_CONTACTS_HREF, "/crm/contacts");
});

test("Accounts nav stays active on Coder 3 detail /crm/accounts/[id]", function () {
  assert.equal(crmNavActive("/crm/accounts", CRM_ACCOUNTS_HREF), true);
  assert.equal(crmNavActive("/crm/accounts/nte-1", CRM_ACCOUNTS_HREF), true);
  assert.equal(crmNavActive("/crm/contacts", CRM_ACCOUNTS_HREF), false);
  assert.equal(crmNavActive("/crm/contacts", CRM_CONTACTS_HREF), true);
  assert.equal(crmNavActive("/crm/accounts/nte-1", CRM_CONTACTS_HREF), false);
  assert.equal(crmNavActive("/crm", CRM_ACCOUNTS_HREF), false);
});
