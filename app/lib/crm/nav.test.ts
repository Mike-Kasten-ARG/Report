import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_ACCOUNTS_HREF,
  CRM_ACTIVITY_HREF,
  CRM_AUDIT_HREF,
  CRM_CONTACTS_HREF,
  CRM_HOME_HREF,
  CRM_NAV,
  CRM_OPPORTUNITIES_HREF,
  crmNavActive,
} from "./nav";

test("CRM shell nav is Accounts | Contacts | Opportunities | Activity | Audit", function () {
  assert.deepEqual(CRM_NAV, [
    { id: "accounts", name: "Accounts", path: "/crm/accounts" },
    { id: "contacts", name: "Contacts", path: "/crm/contacts" },
    { id: "opportunities", name: "Opportunities", path: "/crm/opportunities" },
    { id: "activity", name: "Activity", path: "/crm/activity" },
    { id: "audit", name: "Audit", path: "/crm/audit" },
  ]);
  assert.equal(CRM_HOME_HREF, "/crm/accounts");
  assert.equal(CRM_ACCOUNTS_HREF, "/crm/accounts");
  assert.equal(CRM_CONTACTS_HREF, "/crm/contacts");
  assert.equal(CRM_OPPORTUNITIES_HREF, "/crm/opportunities");
  assert.equal(CRM_ACTIVITY_HREF, "/crm/activity");
  assert.equal(CRM_AUDIT_HREF, "/crm/audit");
  assert.equal(CRM_NAV[CRM_NAV.length - 1].id, "audit");
  assert.equal(
    CRM_NAV.some(function (item) {
      return item.id === "prospects" || item.path === "/crm/prospects";
    }),
    false
  );
});

test("Accounts nav stays active on Coder 3 detail /crm/accounts/[id]", function () {
  assert.equal(crmNavActive("/crm/accounts", CRM_ACCOUNTS_HREF), true);
  assert.equal(crmNavActive("/crm/accounts/nte-1", CRM_ACCOUNTS_HREF), true);
  assert.equal(crmNavActive("/crm/contacts", CRM_ACCOUNTS_HREF), false);
  assert.equal(crmNavActive("/crm/contacts", CRM_CONTACTS_HREF), true);
  assert.equal(crmNavActive("/crm/accounts/nte-1", CRM_CONTACTS_HREF), false);
  assert.equal(crmNavActive("/crm", CRM_ACCOUNTS_HREF), false);
  assert.equal(crmNavActive("/crm/opportunities", CRM_ACCOUNTS_HREF), false);
  assert.equal(crmNavActive("/crm/opportunities", CRM_CONTACTS_HREF), false);
  assert.equal(crmNavActive("/crm/opportunities", CRM_OPPORTUNITIES_HREF), true);
  assert.equal(crmNavActive("/crm/opportunities/dash", CRM_OPPORTUNITIES_HREF), true);
  assert.equal(crmNavActive("/crm/opportunities/q1", CRM_OPPORTUNITIES_HREF), true);
  assert.equal(crmNavActive("/crm/accounts", CRM_OPPORTUNITIES_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_ACTIVITY_HREF), true);
  assert.equal(crmNavActive("/crm/activity", CRM_ACCOUNTS_HREF), false);
  assert.equal(crmNavActive("/crm/accounts", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_CONTACTS_HREF), false);
  assert.equal(crmNavActive("/crm/contacts", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/opportunities", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_OPPORTUNITIES_HREF), false);
  assert.equal(crmNavActive("/crm/audit", CRM_AUDIT_HREF), true);
  assert.equal(crmNavActive("/crm/audit", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_AUDIT_HREF), false);
  assert.equal(crmNavActive("/crm/accounts", CRM_AUDIT_HREF), false);
});
