import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CRM_BOOK_ROLES,
  CRM_MANAGER_REPS_TABLE,
  CRM_USER_ROLES_TABLE,
  crmBookScopeFromRows,
  crmBookScopeOwnerWhere,
  crmBookScopeSalesmanWhere,
  crmBookScopeTokens,
  isCrmBookUnrestricted,
  opportunityMatchesBookScope,
  parseCrmBookRole,
  unrestrictedCrmBookScope,
} from "./bookScope";

const here = dirname(fileURLToPath(import.meta.url));

const MASTER_SESSION = { userId: "u-master", tenantId: "t-1", isMaster: true };
const REP_SESSION = { userId: "u-rep", tenantId: "t-1", isMaster: false };
const MGR_SESSION = { userId: "u-mgr", tenantId: "t-1", isMaster: false };

test("CRM book roles are salesperson | manager | master", function () {
  assert.deepEqual(CRM_BOOK_ROLES, ["salesperson", "manager", "master"]);
  assert.equal(parseCrmBookRole("Salesperson"), "salesperson");
  assert.equal(parseCrmBookRole("MANAGER"), "manager");
  assert.equal(parseCrmBookRole("master"), "master");
  assert.equal(parseCrmBookRole("admin"), null);
  assert.equal(parseCrmBookRole(""), null);
  assert.equal(CRM_USER_ROLES_TABLE, "public.crm_user_roles");
  assert.equal(CRM_MANAGER_REPS_TABLE, "public.crm_manager_reps");
});

test("session.isMaster is always unrestricted", function () {
  const scoped = crmBookScopeFromRows({
    session: MASTER_SESSION,
    roleRow: { role: "salesperson", salesmanCode: "LEE" },
    teamRows: [{ userId: "u-rep", salesmanCode: "PAT" }],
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
    roleRow: { role: "master", salesmanCode: "LEE" },
  });
  assert.equal(scoped.mode, "unrestricted");
  assert.equal(scoped.role, "master");
});

test("missing role row fails open so LIVE lists stay populated until seed", function () {
  const scoped = crmBookScopeFromRows({ session: REP_SESSION, roleRow: null });
  assert.equal(scoped.mode, "unrestricted");
  assert.equal(scoped.role, null);
});

test("salesperson book is self: userId + salesman_code", function () {
  const scoped = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRow: { role: "salesperson", salesmanCode: "Lee" },
  });
  assert.equal(scoped.mode, "self");
  assert.equal(scoped.role, "salesperson");
  assert.deepEqual(scoped.userIds, ["u-rep"]);
  assert.deepEqual(scoped.salesmanCodes, ["Lee"]);
  assert.deepEqual(crmBookScopeTokens(scoped), ["lee", "u-rep"]);
});

test("manager book is team: self plus crm_manager_reps", function () {
  const scoped = crmBookScopeFromRows({
    session: MGR_SESSION,
    roleRow: { role: "manager", salesmanCode: "Sam" },
    teamRows: [
      { userId: "u-rep", salesmanCode: "Lee" },
      { userId: "u-pat", salesmanCode: "Pat" },
      { userId: "u-rep", salesmanCode: "Lee" },
    ],
  });
  assert.equal(scoped.mode, "team");
  assert.equal(scoped.role, "manager");
  assert.deepEqual(scoped.userIds, ["u-mgr", "u-rep", "u-pat"]);
  assert.deepEqual(scoped.salesmanCodes, ["Sam", "Lee", "Pat"]);
});

test("opportunity owner stub matches salesmanCodes or userIds; empty book hides all", function () {
  const self = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRow: { role: "salesperson", salesmanCode: "Lee" },
  });
  assert.equal(opportunityMatchesBookScope("Lee", self), true);
  assert.equal(opportunityMatchesBookScope("u-rep", self), true);
  assert.equal(opportunityMatchesBookScope("Pat", self), false);
  assert.equal(opportunityMatchesBookScope("", self), false);
  assert.equal(opportunityMatchesBookScope("Lee", unrestrictedCrmBookScope("master")), true);

  const emptySelf = crmBookScopeFromRows({
    session: { userId: "", tenantId: "t-1", isMaster: false },
    roleRow: { role: "salesperson", salesmanCode: "" },
  });
  assert.equal(emptySelf.mode, "self");
  assert.equal(opportunityMatchesBookScope("Lee", emptySelf), false);
  assert.equal(crmBookScopeOwnerWhere(emptySelf, 'o."owner"', []), "FALSE");
});

test("copyable SQL stubs: unrestricted TRUE, scoped IN-list, accounts use salesmanCodes only", function () {
  const params: unknown[] = [];
  assert.equal(crmBookScopeOwnerWhere(unrestrictedCrmBookScope("master"), 'o."owner"', params), "TRUE");
  assert.deepEqual(params, []);

  const self = crmBookScopeFromRows({
    session: REP_SESSION,
    roleRow: { role: "salesperson", salesmanCode: "Lee" },
  });
  assert.equal(crmBookScopeOwnerWhere(self, 'o."owner"', params), 'LOWER(TRIM(o."owner"::text)) IN ($1, $2)');
  assert.deepEqual(params, ["lee", "u-rep"]);

  const salesmanParams: unknown[] = ["keep"];
  assert.equal(
    crmBookScopeSalesmanWhere(self, 'c."slsman"', salesmanParams),
    'LOWER(TRIM(c."slsman"::text)) IN ($2)'
  );
  assert.deepEqual(salesmanParams, ["keep", "lee"]);
  assert.equal(crmBookScopeSalesmanWhere(emptySalesperson(), 'c."slsman"', []), "FALSE");
});

function emptySalesperson() {
  return crmBookScopeFromRows({
    session: { userId: "u-rep", tenantId: "t-1", isMaster: false },
    roleRow: { role: "salesperson", salesmanCode: "" },
  });
}

test("owner pack adds role tables; runtime helper does not CREATE or ALTER NTE_*", function () {
  const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_user_roles/);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_manager_reps/);
  assert.match(schemaSql, /role text NOT NULL CHECK \(role IN \('salesperson', 'manager', 'master'\)\)/);
  assert.match(schemaSql, /salesman_code text/);
  assert.match(schemaSql, /manager_user_id text NOT NULL/);
  assert.match(schemaSql, /rep_user_id text NOT NULL/);
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_user_roles/);
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_manager_reps/);
  assert.match(schemaSql, /Never ALTER NTE_\*/);
  assert.doesNotMatch(schemaSql, /ALTER TABLE public\.nte_/i);

  const helper = readFileSync(join(here, "bookScope.ts"), "utf8");
  assert.doesNotMatch(helper, /CREATE TABLE/i);
  assert.doesNotMatch(helper, /ALTER TABLE/i);
  assert.doesNotMatch(helper, /Hermes/i);
  assert.match(helper, /probeCrmTable/);
  assert.match(helper, /export async function resolveCrmBookScope/);
  assert.match(helper, /session\.isMaster is always unrestricted/);

  const route = readFileSync(join(here, "../../api/crm/opportunities/route.ts"), "utf8");
  assert.match(route, /resolveCrmBookScope/);
  assert.match(route, /bookScope/);
  assert.doesNotMatch(route, /CREATE TABLE/i);
});
