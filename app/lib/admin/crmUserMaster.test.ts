import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { bookFromMappings, crmAccessOnForRow, filterCrmUsersForTenant } from "./crmUserMaster";
import { ADMIN_CRM_USERS_HREF, ADMIN_USERS_HREF, isAdminCrmUsersPath, isAdminUsersPath } from "./routes";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("CRM access display honors Master / Demo override and explicit revoke", function () {
  assert.equal(crmAccessOnForRow({ enabled: false, tenantCrm: true, isMaster: true }), true);
  assert.equal(crmAccessOnForRow({ enabled: false, tenantCrm: false, forceDemo: true }), true);
  assert.equal(crmAccessOnForRow({ enabled: false, tenantCrm: true }), false);
  assert.equal(crmAccessOnForRow({ enabled: true, tenantCrm: false }), true);
  assert.equal(crmAccessOnForRow({ enabled: null, tenantCrm: true }), true);
  assert.equal(crmAccessOnForRow({ enabled: null, tenantCrm: false }), false);
});

test("CRM user list filters to the selected tenant only", function () {
  const users = [
    { id: "1", isMaster: true, memberships: [] },
    { id: "2", memberships: [{ tenantId: "t-yb" }] },
    { id: "3", memberships: [{ tenantId: "t-mg" }] },
    { id: "4", memberships: [{ tenantId: "t-yb" }, { tenantId: "t-mg" }] },
  ];
  assert.deepEqual(
    filterCrmUsersForTenant(users, "t-yb").map(function (u) {
      return u.id;
    }),
    ["1", "2", "4"]
  );
  assert.deepEqual(
    filterCrmUsersForTenant(users, "t-mg").map(function (u) {
      return u.id;
    }),
    ["1", "3", "4"]
  );
});

test("book snapshot reads crm_user_salesman mappings for one tenant", function () {
  const book = bookFromMappings([
    { userId: "u1", slsman: "CT", role: "salesperson" },
    { userId: "u1", slsman: "H", role: "salesperson" },
  ]);
  assert.equal(book.role, "salesperson");
  assert.deepEqual(book.slsmanCodes, ["CT", "H"]);
  assert.match(book.book, /CT/);
});

test("CRM User Master pages and APIs are tenant-scoped and stay off BI user PATCH", function () {
  const listApi = read("app/api/admin/crm-users/route.ts");
  const detailApi = read("app/api/admin/crm-users/[id]/route.ts");
  const load = read("app/lib/admin/crmUserMasterLoad.ts");
  const biDetail = read("app/api/admin/users/[id]/route.ts");
  const editor = read("app/components/admin/UserMasterEditor.tsx");
  const crmEditor = read("app/components/admin/CrmUserMasterEditor.tsx");
  const list = read("app/components/admin/CrmUserMasterList.tsx");
  assert.match(listApi, /requireAskMikeAdminApi/);
  assert.match(detailApi, /requireAskMikeAdminApi/);
  assert.match(detailApi, /tenantId is required/);
  assert.match(detailApi, /crmMasterClientErrorResponse/);
  assert.match(load, /userVisibleOnCrmTenant/);
  assert.match(load, /upsertCrmUserAccess/);
  assert.match(load, /backfillCrmUserAccess/);
  assert.match(load, /replaceUserCrmSalesman/);
  assert.match(load, /savedBook/);
  assert.doesNotMatch(load, /book:\s*book,\s*\.\.\.detail/);
  assert.doesNotMatch(biDetail, /body\.crm/);
  assert.doesNotMatch(biDetail, /saveUserCrmBook/);
  assert.doesNotMatch(editor, /Save CRM role/);
  assert.doesNotMatch(editor, /crmBooks/);
  assert.match(editor, /CRM User Master/);
  assert.match(crmEditor, /Grant CRM access/);
  assert.match(list, /ADMIN_USERS_HREF/);
  assert.equal(isAdminCrmUsersPath(ADMIN_CRM_USERS_HREF), true);
  assert.equal(isAdminUsersPath(ADMIN_CRM_USERS_HREF), false);
  assert.equal(ADMIN_USERS_HREF, "/admin/users");
  assert.doesNotMatch(listApi + detailApi + load, /ALTER TABLE nte_/i);
  assert.doesNotMatch(listApi + detailApi + load, /getCrmSql|CRM_DATABASE_URL/);
});
