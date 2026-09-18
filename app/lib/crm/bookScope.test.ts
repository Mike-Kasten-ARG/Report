import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CRM_BOOK_ROLES,
  CRM_USER_SALESMAN_TABLE,
  NTE_CUSTOMER_SALESMAN_CANDIDATES,
  allCrmBookScope,
  CRM_INVOICE_H_TABLE,
  crmBookScopeFromRows,
  crmBookScopeInvoiceCustWhere,
  crmBookScopeSlsmanCodes,
  crmBookScopeSlsmanWhere,
  customerMatchesBookSlsman,
  isCrmBookUnrestricted,
  parseCrmBookRole,
  pickCustomerSalesmanColumn,
  unrestrictedCrmBookScope,
} from "./bookScope";

const here = dirname(fileURLToPath(import.meta.url));

const MASTER_SESSION = { userId: "u-master", tenantId: "t-1", isMaster: true };
const REP_SESSION = { userId: "u-rep", tenantId: "t-1", isMaster: false };
const MGR_SESSION = { userId: "u-mgr", tenantId: "t-1", isMaster: false };

test("CRM book roles are salesperson | manager | master on crm_user_salesman", function () {
  assert.deepEqual(CRM_BOOK_ROLES, ["salesperson", "manager", "master"]);
  assert.equal(parseCrmBookRole("Salesperson"), "salesperson");
  assert.equal(parseCrmBookRole("MANAGER"), "manager");
  assert.equal(parseCrmBookRole("master"), "master");
  assert.equal(parseCrmBookRole("admin"), null);
  assert.equal(CRM_USER_SALESMAN_TABLE, "public.crm_user_salesman");
  assert.equal(CRM_INVOICE_H_TABLE, "public.nte_invoice_h");
  assert.equal(NTE_CUSTOMER_SALESMAN_CANDIDATES[0], "slsman");
  assert.equal(pickCustomerSalesmanColumn(["id", "name", "slsman"]), "slsman");
  assert.equal(pickCustomerSalesmanColumn(["SALESMAN", "id"]), "SALESMAN");
  assert.equal(pickCustomerSalesmanColumn(["id", "name"]), null);
});

test("session.isMaster is always unrestricted", function () {
  const scoped = crmBookScopeFromRows({
    session: MASTER_SESSION,
    roleRows: [{ role: "salesperson", slsman: "LEE" }],
  });
  assert.equal(scoped.mode, "unrestricted");
  assert.equal(scoped.role, "master");
  assert.deepEqual(scoped.salesmanCodes, []);
  assert.equal(isCrmBookUnrestricted(scoped), true);
});

test("CRM role master is unrestricted; missing row fails open", function () {
  assert.equal(
    crmBookScopeFromRows({ session: REP_SESSION, roleRows: [{ role: "master", slsman: "LEE" }] }).mode,
    "unrestricted"
  );
  const open = crmBookScopeFromRows({ session: REP_SESSION, roleRows: [] });
  assert.equal(open.mode, "unrestricted");
  assert.equal(open.role, null);
});

test("salesperson book is self: slsman from crm_user_salesman", function () {
  const scoped = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [
      { role: "salesperson", slsman: "Lee" },
      { role: "salesperson", slsman: "LEE" },
    ],
  });
  assert.equal(scoped.mode, "self");
  assert.equal(scoped.role, "salesperson");
  assert.deepEqual(scoped.userIds, ["u-rep"]);
  assert.deepEqual(scoped.salesmanCodes, ["Lee"]);
  assert.deepEqual(crmBookScopeSlsmanCodes(scoped), ["lee"]);
  assert.equal(customerMatchesBookSlsman("Lee", scoped), true);
  assert.equal(customerMatchesBookSlsman("Pat", scoped), false);
  assert.equal(customerMatchesBookSlsman("", scoped), false);
});

test("manager book is all of the tenant — no reps map", function () {
  const scoped = crmBookScopeFromRows({
    session: MGR_SESSION,
    roleRows: [{ role: "manager", slsman: "Sam" }],
  });
  assert.equal(scoped.mode, "all");
  assert.equal(scoped.role, "manager");
  assert.deepEqual(scoped.salesmanCodes, []);
  assert.equal(isCrmBookUnrestricted(scoped), true);
  assert.equal(isCrmBookUnrestricted(allCrmBookScope("manager")), true);
  assert.equal(customerMatchesBookSlsman("anyone", scoped), true);
});

test("copyable SQL: manager/master TRUE; salesperson filters nte_customer salesman field", function () {
  const params: unknown[] = [];
  assert.equal(crmBookScopeSlsmanWhere(unrestrictedCrmBookScope("master"), "slsman", params), "TRUE");
  assert.equal(crmBookScopeSlsmanWhere(allCrmBookScope("manager"), "slsman", params), "TRUE");
  assert.deepEqual(params, []);

  const self = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "salesperson", slsman: "Lee" }],
  });
  assert.equal(crmBookScopeSlsmanWhere(self, "slsman", params), "LOWER(TRIM(slsman::text)) IN ($1)");
  assert.deepEqual(params, ["lee"]);
  const invoiceSql = crmBookScopeInvoiceCustWhere(self, ["id", "cust_num"], params, ["yb"]);
  assert.match(invoiceSql, /FROM public\.nte_invoice_h h/);
  assert.match(invoiceSql, /h\.slsman/);
  assert.match(invoiceSql, /h\.cust_num/);
  assert.deepEqual(params, ["lee", "lee", "yb"]);

  const empty = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "salesperson", slsman: "" }],
  });
  assert.equal(empty.mode, "self");
  assert.equal(crmBookScopeSlsmanWhere(empty, "slsman", []), "FALSE");
  assert.equal(customerMatchesBookSlsman("Lee", empty), false);
});

test("owner pack is crm_user_salesman; no so_h, no manager_reps, no NTE ALTER", function () {
  const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_user_salesman/);
  assert.match(schemaSql, /user_id text NOT NULL/);
  assert.match(schemaSql, /tenant_id text NOT NULL/);
  assert.match(schemaSql, /slsman text/);
  assert.match(schemaSql, /role text NOT NULL CHECK \(role IN \('salesperson', 'manager', 'master'\)\)/);
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_user_salesman/);
  assert.match(schemaSql, /Never ALTER NTE_\*/);
  assert.doesNotMatch(schemaSql, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_user_slsman/);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_manager_reps/);
  assert.doesNotMatch(schemaSql, /manager_user_id/);
  assert.doesNotMatch(schemaSql, /nte_so_h/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_invoice_h/);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.nte_invoice_h/);
  assert.doesNotMatch(schemaSql, /commission/i);

  const helper = readFileSync(join(here, "bookScope.ts"), "utf8");
  assert.doesNotMatch(helper, /CREATE TABLE/i);
  assert.doesNotMatch(helper, /ALTER TABLE/i);
  assert.doesNotMatch(helper, /Hermes/i);
  assert.doesNotMatch(helper, /commission/i);
  assert.doesNotMatch(helper, /nte_so_h/);
  assert.doesNotMatch(helper, /CREATE TABLE IF NOT EXISTS public\.crm_manager_reps/);
  assert.match(helper, /nte_invoice_h/);
  assert.match(helper, /probeCrmTable/);
  assert.match(helper, /export async function resolveCrmBookScope/);
  assert.match(helper, /nte_customer/);
  assert.match(helper, /User↔slsman only/);

  const accountsRoute = readFileSync(join(here, "../../api/crm/accounts/route.ts"), "utf8");
  assert.match(accountsRoute, /resolveCrmBookScope/);
  assert.match(accountsRoute, /bookScope/);
  assert.doesNotMatch(accountsRoute, /CREATE TABLE/i);

  const accountsSrc = readFileSync(join(here, "accounts.ts"), "utf8");
  assert.match(accountsSrc, /crmBookScopeSlsmanWhere/);
  assert.match(accountsSrc, /crmBookScopeInvoiceCustWhere/);
  assert.match(accountsSrc, /pickCustomerSalesmanColumn/);
  assert.doesNotMatch(accountsSrc, /CREATE TABLE/i);

  const oppRoute = readFileSync(join(here, "../../api/crm/opportunities/route.ts"), "utf8");
  assert.doesNotMatch(oppRoute, /resolveCrmBookScope/);
});
