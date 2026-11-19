import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  accountMatchesQuery,
  accountTouchKeys,
  applyAccountLastTouches,
  crmDatabaseUrlFromEnv,
  crmTenantMatchers,
  nteTenantMatchers,
  formatAccountLastTouch,
  lastTouchesByAccountKey,
  mapCrmAccountRow,
  mapCrmAccountRows,
  parseCreditHold,
  resolveCrmTenantId,
} from "./accountsModel";
import {
  CRM_ACCOUNTS_HREF,
  CRM_CONTACTS_HREF,
  CRM_CONTACTS_QUERY_PARAM,
  CRM_YB_TENANT_ID,
  crmAccount360Href,
  crmAccountApiHref,
  crmAccountVarianceApiHref,
  crmAccountHref,
  crmAccountsApiHref,
  crmAccountsHref,
  crmContactsHref,
  searchQueryFromParams,
} from "./accountsRoutes";

test("Accounts routes use nteCustomerId and leave Contacts/360 contracts stable", function () {
  assert.equal(CRM_ACCOUNTS_HREF, "/crm/accounts");
  assert.equal(crmAccountHref("a1b2"), "/crm/accounts/a1b2");
  assert.equal(crmAccountHref("Acme / East"), "/crm/accounts/Acme%20%2F%20East");
  assert.equal(crmAccountHref("  "), "/crm/accounts");
  assert.equal(crmAccountsHref("acme"), "/crm/accounts?q=acme");
  assert.equal(crmAccountsHref(""), "/crm/accounts");
  assert.equal(crmAccountsHref({ q: "acme", owner: "H" }), "/crm/accounts?q=acme&owner=H");
  assert.equal(crmAccountsApiHref("12"), "/api/crm/accounts?q=12");
  assert.equal(crmAccountApiHref("a1"), "/api/crm/accounts/a1");
  assert.equal(crmAccountVarianceApiHref("a1"), "/api/crm/accounts/a1/variance");
  assert.equal(CRM_CONTACTS_QUERY_PARAM, "nteCustomerId");
  assert.equal(crmContactsHref("a1b2"), "/crm/contacts?nteCustomerId=a1b2");
  assert.equal(crmContactsHref(""), CRM_CONTACTS_HREF);
  assert.equal(crmAccount360Href("1001"), "/mikes-360/customer?customer=1001");
  assert.equal(crmAccount360Href(""), "");
  assert.equal(crmAccount360Href("Unknown"), "");
  assert.equal(searchQueryFromParams({ q: "  beta  " }), "beta");
  assert.equal(searchQueryFromParams({ q: ["first", "second"] }), "first");
});

test("YB tenant UUID resolves from a present tenant id — never from a tag alone", function () {
  assert.equal(CRM_YB_TENANT_ID, "57baba9b-11f3-4fb2-af43-a0354a48421b");
  assert.equal(resolveCrmTenantId(), null);
  assert.equal(resolveCrmTenantId({ tenantCompanyTag: "YB" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "", tenantCompanyTag: "yb" }), null);
  assert.equal(resolveCrmTenantId({ tenantId: "yb" }), CRM_YB_TENANT_ID);
  assert.equal(
    resolveCrmTenantId({ tenantId: "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa" }),
    "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa"
  );
  assert.deepEqual(crmTenantMatchers(CRM_YB_TENANT_ID), [CRM_YB_TENANT_ID]);
  assert.deepEqual(crmTenantMatchers(""), []);
  assert.deepEqual(crmTenantMatchers("   "), []);
  assert.deepEqual(crmTenantMatchers("yb"), []);
  assert.deepEqual(crmTenantMatchers("aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa"), [
    "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa",
  ]);
  assert.deepEqual(nteTenantMatchers(CRM_YB_TENANT_ID), [CRM_YB_TENANT_ID, "yb"]);
  assert.deepEqual(nteTenantMatchers(""), []);
  assert.deepEqual(nteTenantMatchers("aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa", "sup"), [
    "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa",
    "sup",
  ]);
  assert.deepEqual(nteTenantMatchers("aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa", "yb"), [
    "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa",
  ]);
});

test("account search matches name or account_number only", function () {
  const acme = { name: "Acme Supply", accountNumber: "A-1001" };
  assert.equal(accountMatchesQuery(acme, ""), true);
  assert.equal(accountMatchesQuery(acme, "acme"), true);
  assert.equal(accountMatchesQuery(acme, "1001"), true);
  assert.equal(accountMatchesQuery(acme, "A-1001"), true);
  assert.equal(accountMatchesQuery(acme, "zeta"), false);
});

test("mapCrmAccountRow uses nteCustomerId and normalizes credit_hold", function () {
  const account = mapCrmAccountRow({
    nte_customer_id: "cust-1",
    name: "Acme",
    account_number: "A-1",
    status: "Active",
    phone: "555-0100",
    email: "a@example.com",
    credit_hold: "Y",
    inform_customer_id: "1001",
    tenant_id: "57baba9b-11f3-4fb2-af43-a0354a48421b",
  });
  assert.deepEqual(account, {
    nteCustomerId: "cust-1",
    name: "Acme",
    accountNumber: "A-1",
    status: "Active",
    phone: "555-0100",
    email: "a@example.com",
    creditHold: true,
    informCustomerId: "1001",
    tenantId: "57baba9b-11f3-4fb2-af43-a0354a48421b",
  });
  const touched = mapCrmAccountRow({
    id: "cust-2",
    name: "Beta",
    last_touch_at: "2026-09-16T16:00:00.000Z",
  });
  assert.equal(touched && touched.lastTouchAt, "2026-09-16T16:00:00.000Z");
  assert.equal(mapCrmAccountRow({ id: "cust-3", name: "Gamma", last_touch_at: null })?.lastTouchAt, undefined);
  assert.equal(parseCreditHold(true), true);
  assert.equal(parseCreditHold("hold"), true);
  assert.equal(parseCreditHold("N"), false);
  assert.equal(parseCreditHold(null), false);
  assert.equal(mapCrmAccountRow({ name: "No id" }), null);
  assert.equal(mapCrmAccountRows([{ id: "2", name: "Beta" }])[0].nteCustomerId, "2");
  const near = mapCrmAccountRow({
    id: "3",
    name: "Close",
    city: "BROOKLYN",
    state: "NY",
    postal_code: "11230",
    geo_label: "BROOKLYN, NY 11230",
    geo_source: "ship_to",
    distance_miles: 2.4,
  });
  assert.equal(near && near.distanceMiles, 2.4);
  assert.equal(near && near.geoLabel, "Brooklyn, NY 11230");
  const junk = mapCrmAccountRow({
    id: "4",
    name: "N/A",
    status: "null",
    phone: "undefined",
    email: "n/a",
    city: "BROOKLYN",
  });
  assert.equal(junk && junk.name, "");
  assert.equal(junk && junk.status, "");
  assert.equal(junk && junk.phone, "");
  assert.equal(junk && junk.email, "");
  assert.equal(junk && junk.city, "Brooklyn");
  const caps = mapCrmAccountRow({ id: "5", name: "ACME ELECTRIC LLC" });
  assert.equal(caps && caps.name, "Acme Electric LLC");
  assert.equal(near && near.geoSource, "ship_to");
});

test("account last-touch matches nte_customer_id and account_cust_num, not follow_up_at", function () {
  const account = mapCrmAccountRow({
    nte_customer_id: "cust-1",
    name: "Acme",
    account_number: "A-1",
    inform_customer_id: "1001",
  });
  assert.ok(account);
  assert.deepEqual(accountTouchKeys(account), ["cust-1", "a-1", "1001"]);
  const byKey = lastTouchesByAccountKey([
    { account_cust_num: "1001", created_at: "2026-09-10T12:00:00.000Z", follow_up_at: "2026-12-01T12:00:00.000Z" },
    { customer_id: "cust-1", last_touch_at: "2026-09-16T16:00:00.000Z" },
    { account_key: "a-1", last_touch_at: "2026-08-01T08:00:00.000Z" },
    { account_cust_num: "other", follow_up_at: "2026-12-31T00:00:00.000Z" },
  ]);
  assert.equal(byKey["1001"], "2026-09-10T12:00:00.000Z");
  assert.equal(byKey["cust-1"], "2026-09-16T16:00:00.000Z");
  assert.equal(byKey["a-1"], "2026-08-01T08:00:00.000Z");
  assert.equal(byKey.other, undefined);
  const applied = applyAccountLastTouches([account], byKey);
  assert.equal(applied[0].lastTouchAt, "2026-09-16T16:00:00.000Z");
  const empty = applyAccountLastTouches([account], {});
  assert.equal(empty[0].lastTouchAt, undefined);
  assert.equal(formatAccountLastTouch("2026-09-16T16:00:00.000Z"), "Sep 16, 2026");
  assert.equal(formatAccountLastTouch(""), "");
  assert.equal(formatAccountLastTouch(null), "");
});

test("account book scope uses Inform cust_num, not nte_customer slsman", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "accounts.ts"), "utf8");
  assert.match(src, /customerBookWhere/);
  assert.match(src, /customerNums/);
  assert.doesNotMatch(src, /salesmanWhere/);
  assert.match(src, /attachAccountLastTouches/);
  assert.match(src, /public\.crm_activities/);
  assert.match(src, /MAX\(/);
  assert.match(src, /account_cust_num/);
  assert.match(src, /getCrmAccountByIdOrCustNum/);
  assert.match(src, /matchCustNum/);
  assert.match(src, /if \(!cols\.tenantId\) return "FALSE"/);
  assert.doesNotMatch(src, /if \(!cols\.tenantId\) return "TRUE"/);
  assert.match(src, /params\.push\(accountKey\)/);
  assert.match(src, /"\$" \+ params\.length/);
  assert.doesNotMatch(src, /::text = \$1/);
  const getCrmAccountAt = src.indexOf("export async function getCrmAccount(opts:");
  assert.equal(getCrmAccountAt >= 0, true);
  const getCrmAccountNext = src.indexOf("export async function", getCrmAccountAt + 10);
  const getCrmAccountSrc = src.slice(getCrmAccountAt, getCrmAccountNext > 0 ? getCrmAccountNext : src.length);
  assert.match(getCrmAccountSrc, /scope: CrmBookScope;/);
  assert.doesNotMatch(getCrmAccountSrc, /scope\?: CrmBookScope/);
  const listAt = src.indexOf("export async function listCrmAccounts(opts:");
  assert.equal(listAt >= 0, true);
  const listNext = src.indexOf("export async function", listAt + 10);
  const listSrc = src.slice(listAt, listNext > 0 ? listNext : src.length);
  assert.match(listSrc, /scope: CrmBookScope;/);
  assert.doesNotMatch(listSrc, /scope\?: CrmBookScope/);
  const listPageAt = src.indexOf("export async function listCrmAccountsPage(opts:");
  assert.equal(listPageAt >= 0, true);
  const listPageNext = src.indexOf("export async function", listPageAt + 10);
  const listPageSrc = src.slice(listPageAt, listPageNext > 0 ? listPageNext : src.length);
  assert.match(listPageSrc, /scope: CrmBookScope;/);
  assert.doesNotMatch(listPageSrc, /scope\?: CrmBookScope/);
  assert.doesNotMatch(src, /setCrmAccountsSqlForTests/);
  assert.doesNotMatch(src, /sqlForTests/);
  assert.doesNotMatch(src, /::uuid/);
  assert.match(src, /probeCrmTable/);
  assert.doesNotMatch(src, /CREATE TABLE/i);
  assert.doesNotMatch(src, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(src, /commission/i);
  const table = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "..", "..", "crm", "accounts", "AccountsTable.tsx"),
    "utf8"
  );
  assert.match(table, /Last touch/);
  assert.match(table, /formatAccountLastTouch/);
  assert.doesNotMatch(table, /commission/i);
});

test("CRM_DATABASE_URL must not fall back to DATABASE_URL", function () {
  assert.equal(
    crmDatabaseUrlFromEnv({ CRM_DATABASE_URL: "postgres://hermes/crm" }),
    "postgres://hermes/crm"
  );
  assert.throws(function () {
    crmDatabaseUrlFromEnv({});
  }, /CRM_DATABASE_URL is not set/);
  assert.throws(function () {
    crmDatabaseUrlFromEnv({
      CRM_DATABASE_URL: "postgres://shared/db",
      DATABASE_URL: "postgres://shared/db",
    });
  }, /not DATABASE_URL/);
});
