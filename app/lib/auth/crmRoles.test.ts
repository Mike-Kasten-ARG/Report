import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  CRM_USER_SALESMAN_TABLE,
  canAccessCrmBook,
  canEditCrmContactDetails,
  canUseCrmAsk,
  canViewCrmManagerExceptions,
  crmAuthenticatedActor,
  crmRecordActorWrites,
  crmBookModeBadge,
  crmScopeAllowsCustomer,
  crmScopeAllowsOpportunity,
  crmScopeAllowsOwner,
  crmScopeSeesAll,
  customerNumsMatch,
  isMasterSlsmanWildcard,
  isUnassignedCrmOwner,
  parseCrmUserRole,
  resolveCrmBookScope,
  serializeCrmBookScope,
  uniqueSalesmanKeys,
  nteCompanyTagForBook,
} from "./crmRoles";
import {
  canAccessCrmBook as aclCanAccessCrmBook,
  crmScopeAllowsOpportunity as aclAllowsOpportunity,
  crmAuthenticatedActor as aclActor,
  crmRecordActorWrites as aclRecordActorWrites,
} from "./crmAcl";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("Master, manager, and salesperson can edit contact email/phone/job", function () {
  assert.equal(canEditCrmContactDetails({ isMaster: true }), true);
  assert.equal(canEditCrmContactDetails({ role: "master" }), true);
  assert.equal(canEditCrmContactDetails({ role: "manager" }), true);
  assert.equal(canEditCrmContactDetails({ role: "salesperson" }), true);
});

test("CRM roles parse salesperson/manager/master", function () {
  assert.equal(parseCrmUserRole("Manager"), "manager");
  assert.equal(parseCrmUserRole("MASTER"), "master");
  assert.equal(parseCrmUserRole("sales"), "salesperson");
  assert.equal(CRM_USER_SALESMAN_TABLE, "public.crm_user_salesman");
  assert.equal(isMasterSlsmanWildcard("*"), true);
  assert.equal(isMasterSlsmanWildcard("CT"), false);
});

test("forced demo login sees manager full book — not Master admin", function () {
  const demo = resolveCrmBookScope({
    isMaster: false,
    forceDemo: true,
    rows: [{ slsman: "CT", role: "salesperson" }],
  });
  assert.deepEqual(demo, { role: "manager", salesmanKeys: null, customerNums: null });
  assert.equal(crmScopeSeesAll(demo), true);
  assert.equal(crmBookModeBadge(demo).label, "Manager · full book");
  assert.notEqual(crmBookModeBadge(demo).label, "Master · all");
  const masterWins = resolveCrmBookScope({
    isMaster: true,
    forceDemo: true,
    rows: [{ slsman: "CT", role: "salesperson" }],
  });
  assert.equal(masterWins.role, "master");
});

test("isMaster login and role=master see all — slsman=* is not a role", function () {
  assert.deepEqual(resolveCrmBookScope({ isMaster: true, rows: [{ slsman: "CT", role: "salesperson" }] }), {
    role: "master",
    salesmanKeys: null,
    customerNums: null,
  });
  assert.deepEqual(resolveCrmBookScope({ rows: [{ slsman: "*", role: "master" }] }), {
    role: "master",
    salesmanKeys: null,
    customerNums: null,
  });
  assert.equal(crmScopeSeesAll({ role: "master", salesmanKeys: null, customerNums: null }), true);
});

test("manager with Inform codes keeps the team book — no reps map table", function () {
  const scope = resolveCrmBookScope({
    rows: [{ slsman: "CT", role: "manager" }],
  });
  assert.deepEqual(scope, { role: "manager", salesmanKeys: ["CT"] });
  assert.equal(crmScopeSeesAll({ role: "manager", salesmanKeys: ["CT"], customerNums: ["1001"] }), false);
  assert.equal(crmScopeSeesAll({ role: "manager", salesmanKeys: null, customerNums: null }), true);
  assert.equal(canViewCrmManagerExceptions(scope), true);
  assert.equal(canViewCrmManagerExceptions({ role: "salesperson" }), false);
  assert.equal(canAccessCrmBook(scope), true);
  assert.equal(canUseCrmAsk(scope), true);
  assert.equal(aclCanAccessCrmBook(scope), true);
});

test("manager role wins over slsman=* — Master only when is_master / role=master", function () {
  const managerStar = resolveCrmBookScope({
    isMaster: false,
    rows: [{ slsman: "*", role: "manager" }],
  });
  assert.deepEqual(managerStar, { role: "manager", salesmanKeys: null, customerNums: null });
  assert.equal(crmScopeSeesAll(managerStar), true);
  assert.equal(canViewCrmManagerExceptions(managerStar), true);
  assert.deepEqual(crmBookModeBadge(managerStar), {
    role: "manager",
    label: "Manager · full book",
    title: "Manager book — full tenant book",
  });
  const managerTeam = resolveCrmBookScope({
    isMaster: false,
    rows: [
      { slsman: "H", role: "manager" },
      { slsman: "Ct", role: "manager" },
      { slsman: "Sb", role: "manager" },
    ],
  });
  assert.deepEqual(managerTeam.salesmanKeys, ["H", "Ct", "Sb"]);
  assert.equal(crmBookModeBadge(managerTeam).label, "Manager · H+Ct+Sb");
  assert.notEqual(crmBookModeBadge(managerStar).label, "Master · all");

  const salesStar = resolveCrmBookScope({
    isMaster: false,
    rows: [{ slsman: "*", role: "salesperson" }],
  });
  assert.equal(salesStar.role, "salesperson");
  assert.deepEqual(salesStar.salesmanKeys, []);
  assert.equal(crmBookModeBadge(salesStar).label, "Salesperson");

  const salesCodes = resolveCrmBookScope({
    isMaster: false,
    rows: [
      { slsman: "*", role: "salesperson" },
      { slsman: "CT", role: "salesperson" },
      { slsman: "H", role: "salesperson" },
    ],
  });
  assert.equal(salesCodes.role, "salesperson");
  assert.deepEqual(salesCodes.salesmanKeys, ["CT", "H"]);
  assert.equal(crmBookModeBadge(salesCodes).label, "Salesperson · CT+H");

  const masterLogin = resolveCrmBookScope({
    isMaster: true,
    rows: [{ slsman: "*", role: "manager" }],
  });
  assert.equal(masterLogin.role, "master");
  assert.equal(crmBookModeBadge(masterLogin, { isMaster: true }).label, "Master · all");
  assert.equal(crmBookModeBadge(masterLogin).label, "Admin · all");
});

test("salesperson keeps Inform codes; username is not a slsman", function () {
  const mapped = resolveCrmBookScope({
    rows: [
      { slsman: "CT", role: "salesperson" },
      { slsman: "DMB", role: "salesperson" },
      { slsman: "ct", role: "salesperson" },
    ],
  });
  assert.deepEqual(mapped.salesmanKeys, ["CT", "DMB"]);
  assert.equal(mapped.role, "salesperson");
  const empty = resolveCrmBookScope({ rows: [] });
  assert.equal(empty.role, "salesperson");
  assert.deepEqual(empty.salesmanKeys, []);
});

test("customer book match is trim/case insensitive", function () {
  assert.deepEqual(uniqueSalesmanKeys(["CT", "ct", "  GL", ""]), ["CT", "GL"]);
  assert.equal(customerNumsMatch("1001", ["1001", "2002"]), true);
  assert.equal(customerNumsMatch("1001", ["2002"]), false);
  assert.equal(crmScopeAllowsCustomer({ role: "salesperson", salesmanKeys: ["CT"], customerNums: ["1001"] }, "1001"), true);
  assert.equal(crmScopeAllowsCustomer({ role: "salesperson", salesmanKeys: ["CT"], customerNums: ["1001"] }, "9999"), false);
  assert.deepEqual(serializeCrmBookScope({ role: "salesperson", salesmanKeys: ["CT"], customerNums: ["a", "b"] }), {
    role: "salesperson",
    salesmanKeys: ["CT"],
    customerCount: 2,
    mode: "own",
  });
  assert.deepEqual(serializeCrmBookScope({ role: "manager", salesmanKeys: ["H", "Ct"], customerNums: ["a"] }), {
    role: "manager",
    salesmanKeys: ["H", "Ct"],
    customerCount: 1,
    mode: "team",
  });
});

test("opportunity ACL matches assigned customer or owner codes H/Ct/Sb — not Unassigned", function () {
  const sales = { role: "salesperson" as const, salesmanKeys: ["H", "Ct"], customerNums: ["1001"] };
  const manager = { role: "manager" as const, salesmanKeys: ["H", "Ct", "Sb"], customerNums: ["1001", "2002"] };
  const admin = { role: "master" as const, salesmanKeys: null, customerNums: null };
  assert.equal(isUnassignedCrmOwner(""), true);
  assert.equal(isUnassignedCrmOwner("Unassigned"), true);
  assert.equal(isUnassignedCrmOwner("H"), false);
  assert.equal(crmScopeAllowsOwner(sales, "H"), true);
  assert.equal(crmScopeAllowsOwner(sales, "h"), true);
  assert.equal(crmScopeAllowsOwner(sales, "Sb"), false);
  assert.equal(crmScopeAllowsOwner(sales, "Unassigned"), false);
  assert.equal(crmScopeAllowsOpportunity(sales, { owner: "H" }), true);
  assert.equal(crmScopeAllowsOpportunity(sales, { custNum: "1001", owner: "Unassigned" }), true);
  assert.equal(crmScopeAllowsOpportunity(sales, { custNum: "9999", owner: "Unassigned" }), false);
  assert.equal(crmScopeAllowsOpportunity(sales, { custNum: "9999", owner: "Sb" }), false);
  assert.equal(crmScopeAllowsOpportunity(manager, { owner: "Sb" }), true);
  assert.equal(crmScopeAllowsOpportunity(admin, { owner: "Unassigned" }), true);
  assert.equal(aclAllowsOpportunity(sales, { owner: "Ct" }), true);
  assert.deepEqual(crmAuthenticatedActor({ userId: "u1", username: "pat" }), { actorId: "u1", actorLabel: "pat" });
  assert.deepEqual(crmAuthenticatedActor({ userId: "u1" }), { actorId: "u1", actorLabel: "u1" });
  assert.deepEqual(crmAuthenticatedActor({ userId: "u1", name: "Michael Kasten" }), {
    actorId: "u1",
    actorLabel: "Michael Kasten",
  });
  assert.deepEqual(crmAuthenticatedActor({ userId: "u1", username: "mkasten", name: "Michael Kasten" }), {
    actorId: "u1",
    actorLabel: "mkasten",
  });
  assert.deepEqual(aclActor({ userId: "u1", username: "pat" }), { actorId: "u1", actorLabel: "pat" });
  assert.deepEqual(crmRecordActorWrites(["created_by", "created_by_id", "owner"], { userId: "u1", username: "pat" }), [
    { column: "created_by", value: "pat" },
    { column: "created_by_id", value: "u1" },
  ]);
  assert.deepEqual(crmRecordActorWrites(["created_by_id", "owner"], { userId: "u1", username: "pat" }), [
    { column: "created_by_id", value: "u1" },
  ]);
  assert.deepEqual(crmRecordActorWrites(["owner", "name"], { userId: "u1", username: "pat" }), []);
  assert.deepEqual(aclRecordActorWrites(["created_by"], { actorId: "u9", actorLabel: "mike" }), [
    { column: "created_by", value: "mike" },
  ]);
});

test("YB tenant uuid maps to nte company tag yb", function () {
  assert.equal(nteCompanyTagForBook({ companyTag: "YB" }), "yb");
  assert.equal(nteCompanyTagForBook({ tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b" }), "yb");
  assert.equal(nteCompanyTagForBook({}), null);
});

test("CRM list APIs pass book scope", function () {
  const accounts = readFileSync(join(root, "app/api/crm/accounts/route.ts"), "utf8");
  const account = readFileSync(join(root, "app/api/crm/accounts/[id]/route.ts"), "utf8");
  const variance = readFileSync(join(root, "app/api/crm/accounts/[id]/variance/route.ts"), "utf8");
  const opps = readFileSync(join(root, "app/api/crm/opportunities/route.ts"), "utf8");
  const dash = readFileSync(join(root, "app/api/crm/opportunities/dash/route.ts"), "utf8");
  const quotes = readFileSync(join(root, "app/api/crm/quotes/route.ts"), "utf8");
  const quote = readFileSync(join(root, "app/api/crm/quotes/[id]/route.ts"), "utf8");
  const territories = readFileSync(join(root, "app/api/crm/territories/route.ts"), "utf8");
  const assignments = readFileSync(join(root, "app/api/crm/assignments/route.ts"), "utf8");
  assert.match(accounts, /scope: gated\.scope/);
  assert.match(account, /scope: gated\.scope/);
  assert.match(variance, /scope: gated\.scope/);
  assert.match(opps, /scope: gated\.scope/);
  assert.match(territories, /gated\.scope/);
  assert.match(assignments, /gated\.scope/);
  assert.match(opps, /actorId: gated\.userId/);
  assert.match(opps, /actorLabel: gated\.username/);
  assert.match(opps, /createCrmOpportunity/);
  const auth = readFileSync(join(root, "app/lib/crm/accountsAuth.ts"), "utf8");
  assert.match(auth, /crmAuthenticatedActor/);
  assert.match(auth, /name: gated\.name/);
  assert.match(quotes, /actorId: gated\.userId/);
  assert.match(quotes, /actorLabel: gated\.username/);
  assert.match(quotes, /createCrmQuote/);
  assert.match(dash, /scope: gated\.scope/);
  assert.match(quotes, /scope: gated\.scope/);
  assert.match(quote, /scope: gated\.scope/);
});

test("CRM chrome book-mode badge uses live crm_user_salesman scope", function () {
  assert.deepEqual(crmBookModeBadge({ role: "master", salesmanKeys: null }, { isMaster: true }), {
    role: "master",
    label: "Master · all",
    title: "Master book — all accounts in this tenant",
  });
  assert.deepEqual(crmBookModeBadge({ role: "master", salesmanKeys: null }), {
    role: "master",
    label: "Admin · all",
    title: "Admin book — all accounts in this tenant",
  });
  assert.deepEqual(crmBookModeBadge({ role: "manager", salesmanKeys: ["CT"] }), {
    role: "manager",
    label: "Manager · CT",
    title: "Manager book — team codes CT",
  });
  assert.deepEqual(crmBookModeBadge({ role: "manager", salesmanKeys: null }), {
    role: "manager",
    label: "Manager · full book",
    title: "Manager book — full tenant book",
  });
  assert.equal(
    crmBookModeBadge(resolveCrmBookScope({ isMaster: false, rows: [{ slsman: "*", role: "manager" }] })).label,
    "Manager · full book"
  );
  assert.equal(
    crmBookModeBadge(resolveCrmBookScope({ rows: [{ slsman: "*", role: "master" }] })).label,
    "Admin · all"
  );
  assert.equal(
    crmBookModeBadge(resolveCrmBookScope({ isMaster: true, rows: [{ slsman: "*", role: "master" }] }), {
      isMaster: true,
    }).label,
    "Master · all"
  );
  assert.equal(
    crmBookModeBadge(resolveCrmBookScope({ rows: [{ slsman: "CT", role: "salesperson" }] })).label,
    "Salesperson · CT"
  );
  assert.equal(crmBookModeBadge({ role: "salesperson", salesmanKeys: ["CT", "H"] }).label, "Salesperson · CT+H");
  assert.equal(crmBookModeBadge({ role: "salesperson", salesmanKeys: ["CT", "ct", "H"] }).label, "Salesperson · CT+H");
  assert.equal(crmBookModeBadge({ role: "salesperson", salesmanKeys: [] }).label, "Salesperson");
  assert.equal(crmBookModeBadge(null).label, "Salesperson");

  const chrome = readFileSync(join(root, "app/components/CrmChrome.tsx"), "utf8");
  const layout = readFileSync(join(root, "app/crm/layout.tsx"), "utf8");
  const badge = readFileSync(join(root, "app/components/crm/CrmBookModeBadge.tsx"), "utf8");
  const collections = readFileSync(join(root, "app/collections/layout.tsx"), "utf8");
  assert.match(chrome, /bookModeBadge/);
  assert.match(layout, /CrmBookModeBadge/);
  assert.match(layout, /bookModeBadge/);
  assert.match(badge, /resolveCrmPageContext/);
  assert.match(badge, /crmBookModeBadge/);
  assert.match(badge, /isMaster: !!\(user && user\.isMaster\)/);
  assert.match(badge, /data-testid="crm-book-mode"/);
  assert.match(badge, /CRM book mode/);
  const tone = readFileSync(join(root, "app/components/crm/crmBookModeBadgeTone.ts"), "utf8");
  assert.match(tone, /text-sky-700 dark:text-sky-100/);
  assert.match(tone, /text-m-text dark:text-white/);
  assert.doesNotMatch(tone, /bg-m-accent\/20 text-white/);
  assert.doesNotMatch(tone, /bg-m-accent-2\/30 text-white/);
  assert.doesNotMatch(collections, /CrmBookModeBadge|bookModeBadge|crmBookModeBadge/);
  assert.doesNotMatch(chrome + layout + badge, /commission/i);
  assert.doesNotMatch(badge, /ALTER TABLE/i);
  assert.doesNotMatch(badge, /CREATE TABLE/i);
  assert.doesNotMatch(badge, /NTE_\*/);
});

test("store probes crm_user_salesman and never CREATE / never ALTER nte_*", function () {
  const store = readFileSync(join(root, "app/lib/auth/crmRolesStore.ts"), "utf8");
  const roles = readFileSync(join(root, "app/lib/auth/crmRoles.ts"), "utf8");
  const acl = readFileSync(join(root, "app/lib/auth/crmAcl.ts"), "utf8");
  assert.match(store, /SELECT 1 FROM public\.crm_user_salesman LIMIT 0/);
  assert.doesNotMatch(store, /CREATE TABLE/i);
  assert.doesNotMatch(store, /ALTER TABLE/i);
  assert.doesNotMatch(store, /crm_user_role[^s]/);
  assert.doesNotMatch(store, /crm_user_slsman/);
  assert.doesNotMatch(store, /crm_manager_reps/);
  assert.match(store, /FROM public\.nte_so_h/);
  assert.match(store, /TRIM\(h\.slsman\)/);
  assert.match(store, /h\.cust_num/);
  assert.match(store, /role: resolved\.role/);
  assert.doesNotMatch(store, /nte_customer/);
  assert.doesNotMatch(roles, /crm_user_slsman/);
  assert.match(roles, /crm_user_salesman/);
  assert.match(acl, /from "\.\/crmRoles"/);
  assert.match(acl, /crmScopeAllowsOpportunity/);
  assert.match(acl, /scopeCrmOpportunities/);
  assert.match(acl, /crmAuthenticatedActor/);
  assert.match(acl, /crmRecordActorWrites/);
  assert.match(acl, /Coder 5 import path/);
  assert.match(acl, /canManageCrmAssignments/);
  assert.match(acl, /matchTerritoryRule/);
  assert.match(store, /loadAssignedCustomerNums/);
  assert.match(store, /mergeBookCustomerNums/);
  assert.doesNotMatch(store, /ALTER TABLE/i);
});
