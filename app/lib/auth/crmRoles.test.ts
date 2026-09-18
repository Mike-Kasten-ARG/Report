import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  CRM_USER_SALESMAN_TABLE,
  canEditCrmContactDetails,
  canViewCrmManagerExceptions,
  crmBookModeBadge,
  crmScopeAllowsCustomer,
  crmScopeSeesAll,
  customerNumsMatch,
  isMasterSlsmanWildcard,
  parseCrmUserRole,
  resolveCrmBookScope,
  serializeCrmBookScope,
  uniqueSalesmanKeys,
  nteCompanyTagForBook,
} from "./crmRoles";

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

test("manager sees ALL codes / full tenant — no reps map", function () {
  const scope = resolveCrmBookScope({
    rows: [{ slsman: "CT", role: "manager" }],
  });
  assert.deepEqual(scope, { role: "manager", salesmanKeys: null, customerNums: null });
  assert.equal(crmScopeSeesAll({ role: "manager", salesmanKeys: null, customerNums: null }), true);
  assert.equal(canViewCrmManagerExceptions(scope), true);
  assert.equal(canViewCrmManagerExceptions({ role: "salesperson" }), false);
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
  assert.equal(crmBookModeBadge(masterLogin).label, "Master · all");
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
  assert.match(accounts, /scope: gated\.scope/);
  assert.match(account, /scope: gated\.scope/);
  assert.match(variance, /scope: gated\.scope/);
  assert.match(opps, /scope: gated\.scope/);
  assert.match(dash, /scope: gated\.scope/);
  assert.match(quotes, /scope: gated\.scope/);
  assert.match(quote, /scope: gated\.scope/);
});

test("CRM chrome book-mode badge uses live crm_user_salesman scope", function () {
  assert.deepEqual(crmBookModeBadge({ role: "master", salesmanKeys: null }), {
    role: "master",
    label: "Master · all",
    title: "Master book — all accounts in this tenant",
  });
  assert.deepEqual(crmBookModeBadge({ role: "manager", salesmanKeys: ["CT"] }), {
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
  assert.match(badge, /data-testid="crm-book-mode"/);
  assert.match(badge, /CRM book mode/);
  assert.doesNotMatch(collections, /CrmBookModeBadge|bookModeBadge|crmBookModeBadge/);
  assert.doesNotMatch(chrome + layout + badge, /commission/i);
  assert.doesNotMatch(badge, /ALTER TABLE/i);
  assert.doesNotMatch(badge, /CREATE TABLE/i);
  assert.doesNotMatch(badge, /NTE_\*/);
});

test("store probes crm_user_salesman and never CREATE / never ALTER nte_*", function () {
  const store = readFileSync(join(root, "app/lib/auth/crmRolesStore.ts"), "utf8");
  const roles = readFileSync(join(root, "app/lib/auth/crmRoles.ts"), "utf8");
  assert.match(store, /SELECT 1 FROM public\.crm_user_salesman LIMIT 0/);
  assert.doesNotMatch(store, /CREATE TABLE/i);
  assert.doesNotMatch(store, /ALTER TABLE/i);
  assert.doesNotMatch(store, /crm_user_role[^s]/);
  assert.doesNotMatch(store, /crm_user_slsman/);
  assert.doesNotMatch(store, /crm_manager_reps/);
  assert.match(store, /FROM public\.nte_so_h/);
  assert.match(store, /TRIM\(h\.slsman\)/);
  assert.match(store, /h\.cust_num/);
  assert.doesNotMatch(store, /nte_customer/);
  assert.doesNotMatch(roles, /crm_user_slsman/);
  assert.match(roles, /crm_user_salesman/);
});
