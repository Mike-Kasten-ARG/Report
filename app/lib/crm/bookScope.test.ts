import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CRM_BOOK_ROLES,
  CRM_SO_H_TABLE,
  CRM_USER_SALESMAN_TABLE,
  allCrmBookScope,
  crmBookScopeCustNumWhere,
  crmBookScopeFromRows,
  crmBookScopeSlsmanCodes,
  crmBookScopeSlsmanWhere,
  customerMatchesBookCustNums,
  isCrmBookUnrestricted,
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
  assert.equal(parseCrmBookRole(""), null);
  assert.equal(CRM_USER_SALESMAN_TABLE, "public.crm_user_salesman");
  assert.equal(CRM_SO_H_TABLE, "public.nte_so_h");
});

test("session.isMaster is always unrestricted", function () {
  const scoped = crmBookScopeFromRows({
    session: MASTER_SESSION,
    roleRows: [{ role: "salesperson", slsman: "LEE" }],
  });
  assert.equal(scoped.mode, "unrestricted");
  assert.equal(scoped.role, "master");
  assert.deepEqual(scoped.salesmanCodes, []);
  assert.deepEqual(scoped.userIds, []);
  assert.equal(isCrmBookUnrestricted(scoped), true);
  assert.equal(isCrmBookUnrestricted(unrestrictedCrmBookScope("master")), true);
});

test("CRM role master is unrestricted even when session is not Auth.js master", function () {
  const scoped = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "master", slsman: "LEE" }],
  });
  assert.equal(scoped.mode, "unrestricted");
  assert.equal(scoped.role, "master");
});

test("missing role row fails open so LIVE lists stay populated until seed", function () {
  const scoped = crmBookScopeFromRows({ session: REP_SESSION, roleRows: [] });
  assert.equal(scoped.mode, "unrestricted");
  assert.equal(scoped.role, null);
});

test("salesperson book is self: slsman codes from crm_user_salesman", function () {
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
});

test("manager book is all — not a rep list", function () {
  const scoped = crmBookScopeFromRows({
    session: MGR_SESSION,
    roleRows: [{ role: "manager", slsman: "Sam" }],
  });
  assert.equal(scoped.mode, "all");
  assert.equal(scoped.role, "manager");
  assert.deepEqual(scoped.salesmanCodes, []);
  assert.deepEqual(scoped.userIds, ["u-mgr"]);
  assert.equal(isCrmBookUnrestricted(scoped), true);
  assert.equal(isCrmBookUnrestricted(allCrmBookScope("manager")), true);
});

test("salesperson cust_num stub uses nte_so_h.slsman; empty slsman hides all", function () {
  const self = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "salesperson", slsman: "Lee" }],
  });
  assert.equal(customerMatchesBookCustNums("1001", self, ["1001", "2002"]), true);
  assert.equal(customerMatchesBookCustNums("9999", self, ["1001"]), false);
  assert.equal(customerMatchesBookCustNums("1001", unrestrictedCrmBookScope("master"), []), true);
  assert.equal(customerMatchesBookCustNums("1001", allCrmBookScope("manager"), []), true);

  const emptySelf = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "salesperson", slsman: "" }],
  });
  assert.equal(emptySelf.mode, "self");
  assert.equal(crmBookScopeCustNumWhere(emptySelf, 'o."nte_customer_id"', [], ["yb"]), "FALSE");
  assert.equal(customerMatchesBookCustNums("1001", emptySelf, ["1001"]), false);
});

test("copyable SQL: unrestricted/all TRUE; salesperson IN nte_so_h.cust_num", function () {
  const params: unknown[] = [];
  assert.equal(crmBookScopeCustNumWhere(unrestrictedCrmBookScope("master"), 'o."nte_customer_id"', params, ["yb"]), "TRUE");
  assert.equal(crmBookScopeCustNumWhere(allCrmBookScope("manager"), 'o."nte_customer_id"', params, ["yb"]), "TRUE");
  assert.deepEqual(params, []);

  const self = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRows: [{ role: "salesperson", slsman: "Lee" }],
  });
  const sql = crmBookScopeCustNumWhere(self, 'o."nte_customer_id"', params, ["yb", "t-1"]);
  assert.match(sql, /FROM public\.nte_so_h h/);
  assert.match(sql, /LOWER\(TRIM\(h\.slsman::text\)\) IN \(\$1\)/);
  assert.match(sql, /TRIM\(h\.cust_num::text\)/);
  assert.match(sql, /TRIM\(o\."nte_customer_id"::text\) IN \(/);
  assert.deepEqual(params, ["lee", "yb", "t-1"]);

  const slsmanParams: unknown[] = ["keep"];
  assert.equal(crmBookScopeSlsmanWhere(self, 'h."slsman"', slsmanParams), 'LOWER(TRIM(h."slsman"::text)) IN ($2)');
  assert.deepEqual(slsmanParams, ["keep", "lee"]);
});

test("owner pack is crm_user_salesman; runtime does not CREATE or ALTER NTE_*", function () {
  const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_user_salesman/);
  assert.match(schemaSql, /user_id text NOT NULL/);
  assert.match(schemaSql, /tenant_id text NOT NULL/);
  assert.match(schemaSql, /slsman text/);
  assert.match(schemaSql, /role text NOT NULL CHECK \(role IN \('salesperson', 'manager', 'master'\)\)/);
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_user_salesman/);
  assert.match(schemaSql, /GRANT SELECT ON TABLE public\.nte_so_h/);
  assert.match(schemaSql, /Never ALTER NTE_\*/);
  assert.doesNotMatch(schemaSql, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_user_slsman/);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_user_roles/);
  assert.doesNotMatch(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_manager_reps/);
  assert.doesNotMatch(schemaSql, /salesman_code/);
  assert.doesNotMatch(schemaSql, /commission/i);

  const helper = readFileSync(join(here, "bookScope.ts"), "utf8");
  assert.doesNotMatch(helper, /CREATE TABLE/i);
  assert.doesNotMatch(helper, /ALTER TABLE/i);
  assert.doesNotMatch(helper, /Hermes/i);
  assert.doesNotMatch(helper, /commission/i);
  assert.doesNotMatch(helper, /FROM public\.crm_user_slsman/);
  assert.doesNotMatch(helper, /FROM public\.crm_user_roles/);
  assert.doesNotMatch(helper, /crm_manager_reps/);
  assert.match(helper, /probeCrmTable/);
  assert.match(helper, /export async function resolveCrmBookScope/);
  assert.match(helper, /session\.isMaster is always unrestricted/);
  assert.match(helper, /crm_user_salesman/);
  assert.match(helper, /nte_so_h\.slsman/);

  const route = readFileSync(join(here, "../../api/crm/opportunities/route.ts"), "utf8");
  assert.match(route, /resolveCrmBookScope/);
  assert.match(route, /bookScope/);
  assert.doesNotMatch(route, /CREATE TABLE/i);
  assert.doesNotMatch(route, /commission/i);
  assert.doesNotMatch(route, /crm_user_slsman|crm_user_roles|crm_manager_reps/);

  const listSrc = readFileSync(join(here, "opportunities.ts"), "utf8");
  assert.match(listSrc, /crmBookScopeCustNumWhere/);
  assert.doesNotMatch(listSrc, /crmBookScopeOwnerWhere/);
});
