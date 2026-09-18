import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  accountMatchesQuery,
  crmDatabaseUrlFromEnv,
  crmTenantMatchers,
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

test("YB tenant UUID is the default CRM accounts scope", function () {
  assert.equal(CRM_YB_TENANT_ID, "57baba9b-11f3-4fb2-af43-a0354a48421b");
  assert.equal(resolveCrmTenantId(), CRM_YB_TENANT_ID);
  assert.equal(resolveCrmTenantId({ tenantCompanyTag: "YB" }), CRM_YB_TENANT_ID);
  assert.equal(resolveCrmTenantId({ tenantId: "yb" }), CRM_YB_TENANT_ID);
  assert.equal(
    resolveCrmTenantId({ tenantId: "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa" }),
    "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa"
  );
  assert.deepEqual(crmTenantMatchers(CRM_YB_TENANT_ID), [CRM_YB_TENANT_ID, "yb"]);
  assert.deepEqual(crmTenantMatchers("aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa"), [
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
  });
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
  assert.equal(near && near.geoLabel, "BROOKLYN, NY 11230");
  assert.equal(near && near.geoSource, "ship_to");
});

test("account book scope uses Inform cust_num, not nte_customer slsman", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "accounts.ts"), "utf8");
  assert.match(src, /customerBookWhere/);
  assert.match(src, /customerNums/);
  assert.doesNotMatch(src, /salesmanWhere/);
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
