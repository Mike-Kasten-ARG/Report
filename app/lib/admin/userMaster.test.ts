import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MASTER_SETTINGS_TAB_ID, tabIdForPagePath } from "../nav/tabs";
import {
  ADMIN_API_CRM_USERS,
  ADMIN_API_USERS,
  ADMIN_CRM_USERS_HREF,
  ADMIN_PRODUCT_NAME,
  ADMIN_USERS_HREF,
  ADMIN_USERS_NEW_HREF,
  adminCrmUserHref,
  adminUserHref,
  isAdminCrmUsersPath,
  isAdminPath,
  isAdminUsersPath,
} from "./routes";
import {
  filterUserMasterRows,
  isSeededMasterUsername,
  membershipRoleLabel,
  parseUserMasterFilters,
  serializeUserMasterRow,
  type UserMasterRow,
} from "./userMaster";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function user(partial: Partial<UserMasterRow> & { id: string; username: string }): UserMasterRow {
  return {
    id: partial.id,
    username: partial.username,
    active: partial.active !== false,
    isMaster: !!partial.isMaster,
    email: partial.email || null,
    memberships: partial.memberships || [],
  };
}

const yb = {
  tenantId: "t-yb",
  tenantName: "Y&B",
  tenantCompanyTag: "yb",
  role: "sales",
  allowedTabs: ["invoice-dash"],
};

const mg = {
  tenantId: "t-mg",
  tenantName: "MCubed",
  tenantCompanyTag: "mg",
  role: "finance",
  allowedTabs: null,
};

const users: UserMasterRow[] = [
  user({ id: "1", username: "master", isMaster: true }),
  user({ id: "2", username: "pat", memberships: [yb] }),
  user({ id: "3", username: "lee", active: false, memberships: [mg, yb] }),
  user({ id: "4", username: "sam", isMaster: true, memberships: [mg] }),
];

test("seeded master username is the login master account", function () {
  assert.equal(isSeededMasterUsername("master"), true);
  assert.equal(isSeededMasterUsername("Master"), true);
  assert.equal(isSeededMasterUsername("pat"), false);
});

test("filters users by search, status, tenant, role, and kind", function () {
  assert.deepEqual(
    filterUserMasterRows(users, parseUserMasterFilters({ q: "pa" })).map(function (u) {
      return u.username;
    }),
    ["pat"]
  );
  assert.deepEqual(
    filterUserMasterRows(users, parseUserMasterFilters({ status: "inactive" })).map(function (u) {
      return u.username;
    }),
    ["lee"]
  );
  assert.deepEqual(
    filterUserMasterRows(users, parseUserMasterFilters({ kind: "master" })).map(function (u) {
      return u.username;
    }),
    ["master", "sam"]
  );
  assert.deepEqual(
    filterUserMasterRows(users, parseUserMasterFilters({ tenantId: "t-yb", role: "sales" })).map(function (u) {
      return u.username;
    }),
    ["pat", "lee"]
  );
  assert.deepEqual(
    filterUserMasterRows(users, parseUserMasterFilters({ q: "mcubed" })).map(function (u) {
      return u.username;
    }),
    ["lee", "sam"]
  );
  assert.equal(membershipRoleLabel("finance"), "Finance");
});

test("serialize expands null tab grants to the live grantable set", function () {
  const row = serializeUserMasterRow(users[3]);
  assert.equal(row.seededMaster, false);
  assert.equal(row.isMaster, true);
  assert.equal(row.email, null);
  assert.ok(row.memberships[0].allowedTabs.indexOf("invoice-dash") >= 0);
  assert.deepEqual(row.roleLabels, ["Finance"]);
});

test("serialize and search include the user email field", function () {
  const withEmail = user({ id: "5", username: "kim", email: "kim@example.com", memberships: [yb] });
  const row = serializeUserMasterRow(withEmail);
  assert.equal(row.email, "kim@example.com");
  assert.deepEqual(
    filterUserMasterRows([withEmail], parseUserMasterFilters({ q: "kim@example" })).map(function (u) {
      return u.username;
    }),
    ["kim"]
  );
});

test("admin user routes stay under /admin/users for Coder 1 shell", function () {
  assert.equal(ADMIN_USERS_HREF, "/admin/users");
  assert.equal(ADMIN_USERS_NEW_HREF, "/admin/users/new");
  assert.equal(ADMIN_API_USERS, "/api/admin/users");
  assert.equal(adminUserHref("abc"), "/admin/users/abc");
  assert.equal(isAdminUsersPath("/admin/users/abc"), true);
  assert.equal(isAdminUsersPath("/admin/crm-users"), false);
  assert.equal(ADMIN_CRM_USERS_HREF, "/admin/crm-users");
  assert.equal(ADMIN_API_CRM_USERS, "/api/admin/crm-users");
  assert.equal(adminCrmUserHref("abc", "t1"), "/admin/crm-users/abc?tenantId=t1");
  assert.equal(isAdminCrmUsersPath("/admin/crm-users/abc"), true);
  assert.equal(isAdminPath("/admin"), true);
  assert.equal(isAdminPath("/master-settings/users"), false);
  assert.equal(ADMIN_PRODUCT_NAME, "Ask Mike Admin");
});

test("User master pages and APIs reuse Master-only gates and existing stores", function () {
  const layout = read("app/admin/layout.tsx");
  const listApi = read("app/api/admin/users/route.ts");
  const detailApi = read("app/api/admin/users/[id]/route.ts");
  const usersStore = read("app/lib/auth/users.ts");
  const editor = read("app/components/admin/UserMasterEditor.tsx");
  const emailHelpers = read("app/lib/auth/userEmail.ts");
  assert.match(layout, /requireAskMikeAdminPage/);
  assert.match(layout, /AskMikeAdminChrome/);
  assert.match(listApi, /requireAskMikeAdminApi/);
  assert.match(detailApi, /requireAskMikeAdminApi/);
  assert.doesNotMatch(detailApi, /replaceUserCrmSalesman/);
  assert.doesNotMatch(detailApi, /planUserMappings/);
  assert.doesNotMatch(detailApi, /body\.crm/);
  assert.match(usersStore, /replaceMembershipsDetailed/);
  assert.match(usersStore, /setUserPassword/);
  assert.match(usersStore, /email/);
  assert.match(listApi, /email/);
  assert.match(detailApi, /email/);
  assert.doesNotMatch(editor, /CREATE TABLE/i);
  assert.doesNotMatch(editor, /Save CRM role/);
  assert.doesNotMatch(editor, /crmBooks/);
  assert.match(editor, /CRM User Master/);
  assert.match(editor, /View cost &amp; margin/);
  assert.match(editor, /viewCostMargin/);
  assert.match(
    editor,
    /A soft-deleted technician row keeps denying this setting until the login is unlinked or its role is changed/
  );
  assert.match(detailApi, /requestTouchesViewCostMargin/);
  assert.match(listApi, /requestTouchesViewCostMargin/);
  assert.match(editor, /admin-user-email/);
  assert.match(editor, /admin-user-email-error/);
  assert.match(editor, /adminUserEmailFieldError/);
  assert.match(emailHelpers, /Couldn't save: invalid email/);
  assert.match(emailHelpers, /INVALID_EMAIL_FIELD_ERROR/);
  assert.match(listApi, /auditUserEmailChange/);
  assert.match(detailApi, /auditUserEmailChange/);
  const hooks = read("app/lib/audit/hooks.ts");
  assert.match(hooks, /keepSid:\s*null/);
  assert.match(hooks, /revokedAtSec/);
  assert.match(detailApi, /auditUserMasterChange/);
  assert.match(detailApi, /afterIsMaster: storedMaster/);
  assert.doesNotMatch(detailApi, /afterIsMaster: body\.isMaster/);
  assert.match(detailApi, /auditUserActiveChange/);
  assert.match(detailApi, /auditUserMembershipChange/);
  assert.match(listApi, /auditUserMasterChange/);
  assert.match(listApi, /afterIsMaster: storedMaster/);
  assert.match(listApi, /auditUserActiveChange/);
  assert.match(listApi, /auditUserMembershipChange/);
  const masterHookStart = hooks.indexOf("export async function auditUserMasterChange");
  const masterHookEnd = hooks.indexOf("export async function auditUserActiveChange");
  const masterHook = hooks.slice(masterHookStart, masterHookEnd);
  assert.match(masterHook, /USER_MASTER_CHANGE/);
  assert.doesNotMatch(masterHook, /USER_MEMBERSHIP_CHANGE/);
  const masterSettingsApi = read("app/api/master-settings/users/route.ts");
  assert.doesNotMatch(masterSettingsApi, /setUserMasterFlag/);
  assert.doesNotMatch(masterSettingsApi, /typeof body\.isMaster/);
  assert.match(masterSettingsApi, /requestTouchesViewCostMargin/);
  const list = read("app/components/admin/UserMasterList.tsx");
  assert.match(list, />Email</);
  assert.doesNotMatch(listApi, /ALTER TABLE nte_/i);
  assert.doesNotMatch(detailApi, /ALTER TABLE/i);
});

test("nav User Master subtab points at Ask Mike Admin", function () {
  const tabs = read("app/lib/nav/tabs.ts");
  assert.match(tabs, /name: "User Master", path: "\/admin\/users"/);
  assert.match(tabs, /name: "CRM User Master", path: "\/admin\/crm-users"/);
  assert.equal(tabIdForPagePath("/admin/users"), MASTER_SETTINGS_TAB_ID);
  assert.equal(tabIdForPagePath("/admin/users/new"), MASTER_SETTINGS_TAB_ID);
  assert.equal(tabIdForPagePath("/admin/users/abc"), MASTER_SETTINGS_TAB_ID);
  assert.equal(tabIdForPagePath("/admin/crm-users"), MASTER_SETTINGS_TAB_ID);
  assert.equal(tabIdForPagePath("/admin/crm-users/abc"), MASTER_SETTINGS_TAB_ID);
});
