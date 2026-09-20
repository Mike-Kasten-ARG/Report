import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  CRM_ACCOUNT_ASSIGNMENTS_TABLE,
  CRM_ACCOUNT_ASSIGNMENT_HISTORY_TABLE,
  CRM_ASSIGNMENT_SQL,
  CRM_TERRITORIES_TABLE,
  accountsMatchingTerritory,
  assignmentVisibleToScope,
  buildAssignmentHistoryEntry,
  canAssignToSlsman,
  canManageCrmAssignments,
  isAccountReassignment,
  isAssignmentParseError,
  matchTerritoryRule,
  mergeBookCustomerNums,
  parseApplyTerritoryBody,
  parseAssignmentWrite,
  parseTerritoryPatch,
  parseTerritoryWrite,
} from "./assignment";
import {
  canManageCrmAssignments as aclCanManage,
  matchTerritoryRule as aclMatch,
  mergeBookCustomerNums as aclMerge,
} from "../auth/crmAcl";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("territory match is AND across salesperson / geo / branch / customer type", function () {
  const nyRetail = { slsman: "CT", geo: "NY", branch: "01", customerType: "RETAIL", active: true };
  assert.equal(
    matchTerritoryRule(nyRetail, { customerNum: "1001", slsman: "CT", geo: "NY", branch: "01", customerType: "RETAIL" }),
    true
  );
  assert.equal(
    matchTerritoryRule(nyRetail, { customerNum: "1001", slsman: "ct", geo: "ny", branch: "01", customerType: "retail" }),
    true
  );
  assert.equal(
    matchTerritoryRule(nyRetail, { customerNum: "1001", slsman: "H", geo: "NY", branch: "01", customerType: "RETAIL" }),
    false
  );
  assert.equal(
    matchTerritoryRule(nyRetail, { customerNum: "1001", slsman: "CT", geo: "NJ", branch: "01", customerType: "RETAIL" }),
    false
  );
  assert.equal(
    matchTerritoryRule({ slsman: "CT", geo: "", branch: "", customerType: "" }, { customerNum: "1001", slsman: "CT" }),
    true
  );
  assert.equal(matchTerritoryRule({ slsman: "CT" }, { customerNum: "", slsman: "CT" }), false);
  assert.equal(matchTerritoryRule({ slsman: "CT", active: false }, { customerNum: "1001", slsman: "CT" }), false);
  assert.equal(aclMatch({ slsman: "CT", geo: "NY" }, { customerNum: "1", slsman: "CT", geo: "NY" }), true);
  const hits = accountsMatchingTerritory(
    { slsman: "CT", geo: "NY" },
    [
      { customerNum: "1001", slsman: "CT", geo: "NY" },
      { customerNum: "2002", slsman: "CT", geo: "NJ" },
      { customerNum: "3003", slsman: "H", geo: "NY" },
    ]
  );
  assert.deepEqual(
    hits.map(function (row) {
      return row.customerNum;
    }),
    ["1001"]
  );
});

test("reassignment history is who / when / from → to", function () {
  assert.equal(isAccountReassignment("", "CT"), true);
  assert.equal(isAccountReassignment("CT", "CT"), false);
  assert.equal(isAccountReassignment("CT", "ct"), false);
  assert.equal(isAccountReassignment("CT", "H"), true);
  const entry = buildAssignmentHistoryEntry({
    id: "h1",
    tenantId: "t1",
    customerNum: "1001",
    fromSlsman: "CT",
    toSlsman: "H",
    fromTerritoryId: "ter-a",
    toTerritoryId: "ter-b",
    actorUserId: "u-pat",
    actorLabel: "pat",
    assignedAt: "2026-09-20T12:00:00.000Z",
    reason: "coverage split",
  });
  assert.equal(entry.fromSlsman, "CT");
  assert.equal(entry.toSlsman, "H");
  assert.equal(entry.actorUserId, "u-pat");
  assert.equal(entry.actorLabel, "pat");
  assert.equal(entry.assignedAt, "2026-09-20T12:00:00.000Z");
  assert.equal(entry.reason, "coverage split");
});

test("assignment ACL: salespeople see assigned; managers team; admins all", function () {
  const sales = { role: "salesperson" as const, salesmanKeys: ["CT"], customerNums: ["1001"] };
  const manager = { role: "manager" as const, salesmanKeys: ["CT", "H"], customerNums: ["1001", "2002"] };
  const admin = { role: "master" as const, salesmanKeys: null, customerNums: null };
  assert.equal(canManageCrmAssignments(sales), false);
  assert.equal(canManageCrmAssignments(manager), true);
  assert.equal(canManageCrmAssignments(admin), true);
  assert.equal(aclCanManage(manager), true);
  assert.equal(canAssignToSlsman(sales, "CT"), true);
  assert.equal(canAssignToSlsman(sales, "H"), false);
  assert.equal(canAssignToSlsman(manager, "H"), true);
  assert.equal(canAssignToSlsman(admin, "ZZ"), true);
  assert.equal(assignmentVisibleToScope(sales, { slsman: "CT", customerNum: "9999" }), true);
  assert.equal(assignmentVisibleToScope(sales, { slsman: "H", customerNum: "1001" }), true);
  assert.equal(assignmentVisibleToScope(sales, { slsman: "H", customerNum: "9999" }), false);
  assert.equal(assignmentVisibleToScope(manager, { slsman: "H", customerNum: "9999" }), true);
  assert.equal(assignmentVisibleToScope(admin, { slsman: "ZZ", customerNum: "x" }), true);
});

test("book customer nums merge SO book with assignment overlay", function () {
  assert.deepEqual(mergeBookCustomerNums(["1001", "2002"], ["2002", "3003"]), ["1001", "2002", "3003"]);
  assert.deepEqual(mergeBookCustomerNums(["1001"], ["1001", " 1001 "]), ["1001"]);
  assert.deepEqual(aclMerge(["A"], ["a", "B"]), ["A", "B"]);
});

test("parse territory and assignment writes", function () {
  const territory = parseTerritoryWrite({
    name: "NY retail",
    slsman: "CT",
    geo: "NY",
    branch: "01",
    customerType: "RETAIL",
  });
  assert.equal(isAssignmentParseError(territory), false);
  assert.deepEqual(territory, {
    name: "NY retail",
    slsman: "CT",
    geo: "NY",
    branch: "01",
    customerType: "RETAIL",
  });
  assert.equal(isAssignmentParseError(parseTerritoryWrite({ name: "X", slsman: "*" })), true);
  const patch = parseTerritoryPatch({ active: false, geo: "NJ" });
  assert.equal(isAssignmentParseError(patch), false);
  const assign = parseAssignmentWrite({ customerNum: "1001", slsman: "H", reason: "coverage" });
  assert.equal(isAssignmentParseError(assign), false);
  assert.deepEqual(assign, { customerNum: "1001", slsman: "H", reason: "coverage" });
  const apply = parseApplyTerritoryBody({
    customerNums: ["1001", "1001"],
    accounts: [{ customerNum: "2002", geo: "NY", slsman: "CT" }],
    reason: "apply NY",
  });
  assert.deepEqual(apply.customerNums, ["1001"]);
  assert.equal(apply.accounts[0].customerNum, "2002");
  assert.equal(apply.reason, "apply NY");
});

test("owner SQL and store stay on BI and never ALTER NTE_*", function () {
  const sql = read(CRM_ASSIGNMENT_SQL);
  assert.equal(CRM_TERRITORIES_TABLE, "public.crm_territories");
  assert.equal(CRM_ACCOUNT_ASSIGNMENTS_TABLE, "public.crm_account_assignments");
  assert.equal(CRM_ACCOUNT_ASSIGNMENT_HISTORY_TABLE, "public.crm_account_assignment_history");
  assert.match(sql, /BI DATABASE_URL/);
  assert.match(sql, /Do NOT run against CRM_DATABASE_URL/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.crm_territories/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.crm_account_assignments/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.crm_account_assignment_history/);
  assert.match(sql, /UNIQUE \(tenant_id, customer_num\)/);
  assert.match(sql, /from_slsman/);
  assert.match(sql, /to_slsman/);
  assert.match(sql, /actor_user_id/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.crm_territories/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE public\.crm_account_assignment_history/);
  assert.match(sql, /Never ALTER NTE_\*/);
  assert.doesNotMatch(sql, /ALTER TABLE(?: IF EXISTS)?(?: public\.)?nte_/i);
  const store = read("app/lib/crm/assignmentStore.ts");
  assert.match(store, /SELECT 1 FROM public\.crm_territories LIMIT 0/);
  assert.match(store, /SELECT 1 FROM public\.crm_account_assignments LIMIT 0/);
  assert.match(store, /SELECT 1 FROM public\.crm_account_assignment_history LIMIT 0/);
  assert.ok(
    store.indexOf("SELECT 1 FROM public.crm_territories LIMIT 0") <
      store.indexOf("CREATE TABLE IF NOT EXISTS public.crm_territories")
  );
  assert.ok(
    store.indexOf("SELECT 1 FROM public.crm_account_assignments LIMIT 0") <
      store.indexOf("CREATE TABLE IF NOT EXISTS public.crm_account_assignments")
  );
  assert.ok(
    store.indexOf("SELECT 1 FROM public.crm_account_assignment_history LIMIT 0") <
      store.indexOf("CREATE TABLE IF NOT EXISTS public.crm_account_assignment_history")
  );
  assert.match(store, /from "\.\.\/db"/);
  assert.match(store, /getSql/);
  assert.doesNotMatch(store, /getCrmSql|CRM_DATABASE_URL/);
  assert.doesNotMatch(store, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(store, /master-settings\/crm-salesman/);
  const crmSchema = read("app/lib/crm/schema.sql");
  assert.doesNotMatch(crmSchema, /crm_territories|crm_account_assignments/);
});

test("APIs expose assignment helpers and leave Coder 5 roles UI alone", function () {
  const territories = read("app/api/crm/territories/route.ts");
  const apply = read("app/api/crm/territories/[id]/apply/route.ts");
  const assignments = read("app/api/crm/assignments/route.ts");
  const history = read("app/api/crm/assignments/history/route.ts");
  const acl = read("app/lib/auth/crmAcl.ts");
  const rolesStore = read("app/lib/auth/crmRolesStore.ts");
  const adminPage = read("app/master-settings/crm-salesman/page.tsx");
  const badge = read("app/components/crm/CrmBookModeBadge.tsx");
  assert.match(territories, /requireCrmAccountsApi/);
  assert.match(territories, /canManageCrmAssignments/);
  assert.match(territories, /parseTerritoryWrite/);
  assert.match(apply, /applyCrmTerritory/);
  assert.match(assignments, /assignCrmAccount/);
  assert.match(assignments, /actorId: gated\.userId/);
  assert.match(history, /listCrmAssignmentHistory/);
  assert.match(acl, /canManageCrmAssignments/);
  assert.match(acl, /matchTerritoryRule/);
  assert.match(acl, /Coder 5/);
  assert.match(rolesStore, /loadAssignedCustomerNums/);
  assert.match(rolesStore, /mergeBookCustomerNums/);
  assert.doesNotMatch(adminPage, /crm_territories|crm_account_assignments/);
  assert.doesNotMatch(badge, /crm_territories|canManageCrmAssignments/);
});
