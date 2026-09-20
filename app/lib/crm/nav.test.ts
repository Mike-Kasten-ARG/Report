import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_ACCOUNTS_HREF,
  CRM_ACTIVITY_HREF,
  CRM_AUDIT_HREF,
  CRM_FIELD_HREF,
  CRM_ROUTE_HREF,
  CRM_TODAY_HREF,
  CRM_CONTACTS_HREF,
  CRM_HOME_HREF,
  CRM_HOMEPAGE_HREF,
  CRM_NAV,
  CRM_OPPORTUNITIES_DASH_HREF,
  CRM_OPPORTUNITIES_HREF,
  crmNavActive,
  isCrmHomePath,
  isCrmOpportunitiesDashPath,
} from "./nav";

test("CRM shell nav is Home | Accounts | Contacts | Pipeline | Manager Dashboard | Activity | Today | Audit", function () {
  assert.deepEqual(CRM_NAV, [
    { id: "home", name: "Home", path: "/crm" },
    { id: "accounts", name: "Accounts", path: "/crm/accounts" },
    { id: "contacts", name: "Contacts", path: "/crm/contacts" },
    { id: "opportunities", name: "Pipeline", path: "/crm/opportunities" },
    { id: "dash", name: "Manager Dashboard", path: "/crm/opportunities/dash" },
    { id: "activity", name: "Activity", path: "/crm/activity" },
    { id: "today", name: "Today", path: "/crm/today" },
    { id: "audit", name: "Audit", path: "/crm/audit" },
  ]);
  assert.equal(CRM_HOME_HREF, "/crm");
  assert.equal(CRM_HOMEPAGE_HREF, "/crm/homepage");
  assert.equal(CRM_ACCOUNTS_HREF, "/crm/accounts");
  assert.equal(CRM_CONTACTS_HREF, "/crm/contacts");
  assert.equal(CRM_OPPORTUNITIES_HREF, "/crm/opportunities");
  assert.equal(CRM_OPPORTUNITIES_DASH_HREF, "/crm/opportunities/dash");
  assert.equal(CRM_ACTIVITY_HREF, "/crm/activity");
  assert.equal(CRM_TODAY_HREF, "/crm/today");
  assert.equal(CRM_FIELD_HREF, "/crm/field");
  assert.equal(CRM_ROUTE_HREF, "/crm/route");
  assert.equal(CRM_AUDIT_HREF, "/crm/audit");
  assert.equal(CRM_NAV[0].id, "home");
  assert.equal(CRM_NAV[CRM_NAV.length - 1].id, "audit");
  assert.equal(
    CRM_NAV.some(function (item) {
      return item.path === "/crm/prospects";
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
  assert.equal(crmNavActive("/crm/opportunities/dash", CRM_OPPORTUNITIES_HREF), false);
  assert.equal(crmNavActive("/crm/opportunities/dash", CRM_OPPORTUNITIES_DASH_HREF), true);
  assert.equal(crmNavActive("/crm/opportunities/q1", CRM_OPPORTUNITIES_HREF), true);
  assert.equal(crmNavActive("/crm/opportunities/q1", CRM_OPPORTUNITIES_DASH_HREF), false);
  assert.equal(isCrmOpportunitiesDashPath("/crm/opportunities/dash"), true);
  assert.equal(isCrmOpportunitiesDashPath("/crm/opportunities"), false);
  assert.equal(crmNavActive("/crm/accounts", CRM_OPPORTUNITIES_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_ACTIVITY_HREF), true);
  assert.equal(crmNavActive("/crm/today", CRM_TODAY_HREF), true);
  assert.equal(crmNavActive("/crm/field", CRM_TODAY_HREF), true);
  assert.equal(crmNavActive("/crm/route", CRM_TODAY_HREF), true);
  assert.equal(crmNavActive("/crm/today", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_TODAY_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_ACCOUNTS_HREF), false);
  assert.equal(crmNavActive("/crm/accounts", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_CONTACTS_HREF), false);
  assert.equal(crmNavActive("/crm/contacts", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/opportunities", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_OPPORTUNITIES_HREF), false);
  assert.equal(crmNavActive("/crm/today", CRM_TODAY_HREF), true);
  assert.equal(crmNavActive("/crm/today", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_TODAY_HREF), false);
  assert.equal(crmNavActive("/crm/audit", CRM_AUDIT_HREF), true);
  assert.equal(crmNavActive("/crm/audit", CRM_ACTIVITY_HREF), false);
  assert.equal(crmNavActive("/crm/activity", CRM_AUDIT_HREF), false);
  assert.equal(crmNavActive("/crm/accounts", CRM_AUDIT_HREF), false);
});

test("Home nav is exact /crm and /crm/homepage only", function () {
  assert.equal(isCrmHomePath("/crm"), true);
  assert.equal(isCrmHomePath("/crm/"), true);
  assert.equal(isCrmHomePath("/crm/homepage"), true);
  assert.equal(isCrmHomePath("/crm/accounts"), false);
  assert.equal(crmNavActive("/crm", CRM_HOME_HREF), true);
  assert.equal(crmNavActive("/crm/homepage", CRM_HOME_HREF), true);
  assert.equal(crmNavActive("/crm/accounts", CRM_HOME_HREF), false);
  assert.equal(crmNavActive("/crm/contacts", CRM_HOME_HREF), false);
  assert.equal(crmNavActive("/crm/opportunities", CRM_HOME_HREF), false);
});
