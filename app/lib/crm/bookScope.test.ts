import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CRM_BOOK_FACT_SOURCES,
  CRM_BOOK_MASTER_SLSMAN,
  CRM_BOOK_ROLES,
  CRM_INVOICE_H_TABLE,
  CRM_QUOTES_H_TABLE,
  CRM_SO_H_TABLE,
  CRM_USER_SALESMAN_TABLE,
  allCrmBookScope,
  crmBookScopeDocCustWhere,
  crmBookScopeFromRows,
  crmBookScopeSlsmanCodes,
  crmBookScopeSlsmanWhere,
  customerMatchesBookDocs,
  customerMatchesBookSlsman,
  dominantSlsmanFromFacts,
  isCrmBookMasterSlsman,
  isCrmBookUnrestricted,
  latestSlsmanFromFacts,
  parseCrmBookRole,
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
  assert.equal(CRM_BOOK_MASTER_SLSMAN, "*");
  assert.equal(isCrmBookMasterSlsman("*"), true);
  assert.equal(isCrmBookMasterSlsman("LEE"), false);
  assert.equal(CRM_INVOICE_H_TABLE, "public.nte_invoice_h");
  assert.equal(CRM_SO_H_TABLE, "public.nte_so_h");
  assert.equal(CRM_QUOTES_H_TABLE, "public.nte_quotes_h");
  assert.deepEqual(
    CRM_BOOK_FACT_SOURCES.map(function (s) {
      return s.table;
    }),
    ["nte_so_h", "nte_invoice_h", "nte_quotes_h"]
  );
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
  const star = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "master", slsman: "*" }],
  });
  assert.equal(star.mode, "unrestricted");
  assert.equal(star.role, "master");
  assert.deepEqual(star.salesmanCodes, []);
  assert.deepEqual(crmBookScopeSlsmanCodes(star), []);
  const starOnly = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "salesperson", slsman: "*" }],
  });
  assert.equal(starOnly.mode, "unrestricted");
  assert.equal(starOnly.role, "master");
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

  const multi = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [
      { role: "salesperson", slsman: "Lee" },
      { role: "salesperson", slsman: "Pat" },
    ],
  });
  assert.deepEqual(multi.salesmanCodes, ["Lee", "Pat"]);
  assert.deepEqual(crmBookScopeSlsmanCodes(multi), ["lee", "pat"]);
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

test("salesperson book uses nte_so_h slsman → cust_num, not nte_customer", function () {
  const params: unknown[] = [];
  assert.equal(crmBookScopeSlsmanWhere(unrestrictedCrmBookScope("master"), "h.slsman", params), "TRUE");
  assert.equal(crmBookScopeSlsmanWhere(allCrmBookScope("manager"), "h.slsman", params), "TRUE");
  assert.deepEqual(params, []);

  const self = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "salesperson", slsman: "Lee" }],
  });
  assert.equal(crmBookScopeSlsmanWhere(self, "h.slsman", params), "LOWER(TRIM(h.slsman::text)) IN ($1)");
  assert.deepEqual(params, ["lee"]);

  const soSql = crmBookScopeDocCustWhere(self, ["id", "cust_num"], params, ["yb"]);
  assert.match(soSql, /FROM public\.nte_so_h h/);
  assert.match(soSql, /h\.slsman/);
  assert.match(soSql, /h\.cust_num/);
  assert.match(soSql, /DISTINCT ON/);
  assert.match(soSql, /h\."date" DESC NULLS LAST/);
  assert.match(soSql, /COUNT\(\*\)/);
  assert.match(soSql, /UNION/);
  assert.doesNotMatch(soSql, /nte_customer\.\w*sls/);
  assert.deepEqual(params, ["lee", "lee", "yb"]);

  const invoiceSql = crmBookScopeDocCustWhere(self, ["id"], [], ["yb"], CRM_BOOK_FACT_SOURCES[1]);
  assert.match(invoiceSql, /FROM public\.nte_invoice_h h/);
  assert.match(invoiceSql, /h\.inv_date/);

  const quoteSql = crmBookScopeDocCustWhere(self, ["id"], [], ["yb"], CRM_BOOK_FACT_SOURCES[2]);
  assert.match(quoteSql, /FROM public\.nte_quotes_h h/);
  assert.match(quoteSql, /h\.quote_date/);

  const empty = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "salesperson", slsman: "" }],
  });
  assert.equal(empty.mode, "self");
  assert.equal(crmBookScopeSlsmanWhere(empty, "h.slsman", []), "FALSE");
  assert.equal(crmBookScopeDocCustWhere(empty, ["id"], [], ["yb"]), "FALSE");
  assert.equal(customerMatchesBookSlsman("Lee", empty), false);
  assert.equal(
    customerMatchesBookDocs([{ slsman: "Lee", date: "2026-01-01" }], empty),
    false
  );
});

test("latest and dominant fact slsman decide the salesperson book", function () {
  const self = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "salesperson", slsman: "Lee" }],
  });
  const facts = [
    { slsman: "Pat", date: "2024-01-01" },
    { slsman: "Pat", date: "2024-06-01" },
    { slsman: "Lee", date: "2026-03-01" },
  ];
  assert.equal(latestSlsmanFromFacts(facts), "lee");
  assert.equal(dominantSlsmanFromFacts(facts), "pat");
  assert.equal(customerMatchesBookDocs(facts, self), true);

  const olderBook = [
    { slsman: "Lee", date: "2023-01-01" },
    { slsman: "Pat", date: "2026-01-01" },
    { slsman: "Pat", date: "2026-02-01" },
  ];
  assert.equal(latestSlsmanFromFacts(olderBook), "pat");
  assert.equal(dominantSlsmanFromFacts(olderBook), "pat");
  assert.equal(customerMatchesBookDocs(olderBook, self), false);

  const dominantOnly = [
    { slsman: "Lee", date: "2024-01-01" },
    { slsman: "Lee", date: "2024-02-01" },
    { slsman: "Pat", date: "2026-09-01" },
  ];
  assert.equal(latestSlsmanFromFacts(dominantOnly), "pat");
  assert.equal(dominantSlsmanFromFacts(dominantOnly), "lee");
  assert.equal(customerMatchesBookDocs(dominantOnly, self), true);
  assert.equal(customerMatchesBookDocs([], self), false);
  assert.equal(customerMatchesBookDocs(facts, unrestrictedCrmBookScope("master")), true);
});

test("owner pack is crm_user_salesman; no customer slsman, no manager_reps, no NTE ALTER", function () {
  const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_user_salesman/);
  assert.match(schemaSql, /user_id text NOT NULL/);
  assert.match(schemaSql, /tenant_id text NOT NULL/);
  assert.match(schemaSql, /slsman text NOT NULL/);
  assert.match(schemaSql, /role text NOT NULL CHECK \(role IN \('salesperson', 'manager', 'master'\)\)/);
  assert.match(schemaSql, /PRIMARY KEY \(user_id, tenant_id, slsman\)/);
  assert.match(schemaSql, /tenants\.id/);
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_user_salesman/);
  assert.match(schemaSql, /Never ALTER NTE_\*/);
  assert.match(schemaSql, /users\.id/);
  assert.match(schemaSql, /Sentinel slsman='\*'/);
  assert.doesNotMatch(schemaSql, /PRIMARY KEY \(user_id, tenant_id\)\s*\)/);
  assert.doesNotMatch(schemaSql, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_user_slsman/);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_manager_reps/);
  assert.doesNotMatch(schemaSql, /manager_user_id/);
  assert.doesNotMatch(schemaSql, /ALTER TABLE public\.users/i);
  assert.doesNotMatch(schemaSql, /users\.slsman/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_invoice_h/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_so_h/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_quotes_h/);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.nte_invoice_h/);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.nte_so_h/);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.nte_quotes_h/);
  assert.doesNotMatch(schemaSql, /commission/i);

  const helper = readFileSync(join(here, "bookScope.ts"), "utf8");
  assert.doesNotMatch(helper, /CREATE TABLE/i);
  assert.doesNotMatch(helper, /ALTER TABLE/i);
  assert.doesNotMatch(helper, /Hermes/i);
  assert.doesNotMatch(helper, /commission/i);
  assert.doesNotMatch(helper, /CREATE TABLE IF NOT EXISTS public\.crm_manager_reps/);
  assert.doesNotMatch(helper, /pickCustomerSalesmanColumn/);
  assert.doesNotMatch(helper, /NTE_CUSTOMER_SALESMAN/);
  assert.doesNotMatch(helper, /FROM public\.users/);
  assert.doesNotMatch(helper, /users\.slsman/);
  assert.doesNotMatch(helper, /nte_customer\.\w*sls/);
  assert.match(helper, /nte_invoice_h/);
  assert.match(helper, /nte_so_h/);
  assert.match(helper, /nte_quotes_h/);
  assert.match(helper, /nte_customer/);
  assert.match(helper, /latest/);
  assert.match(helper, /dominant/);
  assert.match(helper, /probeCrmTable/);
  assert.match(helper, /export async function resolveCrmBookScope/);
  assert.match(helper, /PK \(user_id, tenant_id, slsman\)/);
  assert.match(helper, /have no slsman/);
  assert.match(helper, /users\.id/);
  assert.match(helper, /tenants\.id/);
  assert.match(helper, /slsman='\*'/);

  const accountsRoute = readFileSync(join(here, "../../api/crm/accounts/route.ts"), "utf8");
  assert.match(accountsRoute, /resolveCrmBookScope/);
  assert.match(accountsRoute, /bookScope/);
  assert.doesNotMatch(accountsRoute, /CREATE TABLE/i);

  const accountsSrc = readFileSync(join(here, "accounts.ts"), "utf8");
  assert.match(accountsSrc, /crmBookScopeDocCustWhere/);
  assert.match(accountsSrc, /pickCrmBookFactSource/);
  assert.doesNotMatch(accountsSrc, /pickCustomerSalesmanColumn/);
  assert.doesNotMatch(accountsSrc, /cols\.salesman/);
  assert.doesNotMatch(accountsSrc, /crmBookScopeSlsmanWhere/);
  assert.doesNotMatch(accountsSrc, /users\.slsman/);
  assert.doesNotMatch(accountsSrc, /FROM public\.users/);
  assert.doesNotMatch(accountsSrc, /CREATE TABLE/i);

  const oppRoute = readFileSync(join(here, "../../api/crm/opportunities/route.ts"), "utf8");
  assert.doesNotMatch(oppRoute, /resolveCrmBookScope/);
});
