import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { isContactCreateParseError, parseContactCreate, splitContactName } from "./contactCreate";
import {
  CONTACT_PROFILE_WRITE_PUBLIC,
  CRM_CONTACT_CREATED_EVENT_TYPE,
  rethrowContactProfileWrite,
  shapeContact,
} from "./contacts";
import { CONTACT_OVERRIDE_SETUP_ERROR } from "./contactOverrides";
import { normalizeCrmContact } from "./contactsClient";
import {
  andContactCustomerOnlySql,
  contactAccountLabel,
  contactColumnListSql,
  contactCustomerOnlySql,
  contactDisplayName,
  contactPrimaryLine,
  contactReturningSql,
  contactSelectSql,
  CRM_CONTACT_CUSTOMER_PARTY,
  CRM_CONTACT_VENDOR_PARTY,
  decodeCompositeContactId,
  encodeCompositeContactId,
  isCrmCustomerPartyType,
  isLockedContactColumn,
  likePattern,
  mapContactColumns,
  parseContactFilters,
  pickContactsMasterTable,
  pickCustomerAccountColumns,
  pickCustomerAccountTable,
  quoteIdent,
  quoteRelation,
  selectableContactColumns,
  wrapWithAccountName,
  bindContactTenantAnySql,
  contactListCountSql,
  contactListPartyTypesSql,
  contactTenantAnySql,
} from "./contactsSource";
import { crmContactsDatabaseUrlFromEnv } from "./contactsDb";
import { CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "./accountsRoutes";
import { TenantAuthError } from "../auth/tenantAuthError";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";
import { contactAccountHref, crmAccountHref, crmContactDetailHref, crmContactsApiHref, crmContactsByAccountHref } from "./routes";

test("pickContactsMasterTable prefers public.nte_contacts over master/crm names", function () {
  const picked = pickContactsMasterTable([
    { schema: "public", name: "crm_contacts", type: "BASE TABLE" },
    { schema: "public", name: "NTE_CONTACTS_MASTER", type: "BASE TABLE" },
    { schema: "public", name: "nte_contacts", type: "BASE TABLE" },
  ]);
  assert.equal(picked && picked.name, "nte_contacts");
});

test("pickContactsMasterTable ignores crm_contacts when nte_contacts is absent", function () {
  assert.equal(
    pickContactsMasterTable([{ schema: "public", name: "crm_contacts", type: "BASE TABLE" }]),
    null
  );
  const fallback = pickContactsMasterTable([
    { schema: "public", name: "crm_contacts", type: "BASE TABLE" },
    { schema: "public", name: "NTE_CONTACTS_MASTER", type: "BASE TABLE" },
  ]);
  assert.equal(fallback && fallback.name, "NTE_CONTACTS_MASTER");
});

test("CIM lockdown columns are never selected from nte_contacts", function () {
  assert.equal(isLockedContactColumn("password_hash"), true);
  assert.equal(isLockedContactColumn("PASSWORD_HASH"), true);
  assert.equal(isLockedContactColumn("hashed_password"), true);
  assert.equal(isLockedContactColumn("password"), true);
  assert.equal(isLockedContactColumn("email"), false);
  const cols = [
    { name: "id" },
    { name: "password_hash" },
    { name: "name" },
    { name: "email" },
  ];
  assert.deepEqual(selectableContactColumns(cols), ["id", "name", "email"]);
  const sql = contactSelectSql('"public"."nte_contacts"', cols);
  assert.equal(sql, 'SELECT "id", "name", "email" FROM "public"."nte_contacts"');
  assert.doesNotMatch(sql, /password/i);
  assert.doesNotMatch(sql, /SELECT \*/);
  assert.equal(contactReturningSql(cols), 'RETURNING "id", "name", "email"');
  assert.doesNotMatch(contactColumnListSql(cols), /password/i);
  assert.throws(function () {
    contactSelectSql('"public"."nte_contacts"', [{ name: "password_hash" }]);
  }, /no selectable columns/);
});

test("quoteIdent rejects unsafe SQL identifiers", function () {
  assert.equal(quoteIdent("nte_contacts"), '"nte_contacts"');
  assert.equal(quoteIdent("NTE_CONTACTS"), '"NTE_CONTACTS"');
  assert.equal(quoteRelation("public", "nte_contacts"), '"public"."nte_contacts"');
  assert.throws(function () {
    quoteIdent('nte"; DROP TABLE');
  });
});

test("mapContactColumns accepts Inform / Hermes naming", function () {
  const map = mapContactColumns([
    { name: "PARTY_TYPE" },
    { name: "FIRST_NAME" },
    { name: "LAST_NAME" },
    { name: "EMAIL" },
    { name: "PHONE" },
    { name: "NTE_CUSTOMER_ID" },
    { name: "INFORM_CUSTOMER_ID" },
    { name: "TITLE" },
    { name: "CONTACT_ID" },
  ]);
  assert.equal(map.partyType, "PARTY_TYPE");
  assert.equal(map.firstName, "FIRST_NAME");
  assert.equal(map.lastName, "LAST_NAME");
  assert.equal(map.email, "EMAIL");
  assert.equal(map.phone, "PHONE");
  assert.equal(map.nteCustomerId, "NTE_CUSTOMER_ID");
  assert.equal(map.informCustomerId, "INFORM_CUSTOMER_ID");
  assert.equal(map.title, "TITLE");
  assert.equal(map.id, "CONTACT_ID");
});

test("mapContactColumns keeps contact_type off party_type", function () {
  const map = mapContactColumns([
    { name: "party_type" },
    { name: "contact_type" },
    { name: "is_primary_email" },
    { name: "dont_send_mass_mail" },
    { name: "email" },
  ]);
  assert.equal(map.partyType, "party_type");
  assert.equal(map.contactType, "contact_type");
  assert.equal(map.isPrimaryEmail, "is_primary_email");
  assert.equal(map.dontSendMassMail, "dont_send_mass_mail");
  assert.equal(map.email, "email");
});

test("mapContactColumns prefers nte_customer_id over generic customer_id", function () {
  const map = mapContactColumns([{ name: "customer_id" }, { name: "nte_customer_id" }]);
  assert.equal(map.nteCustomerId, "nte_customer_id");
});

test("contact display name falls back first/last then email", function () {
  assert.equal(contactDisplayName({ name: "Ada Lovelace" }), "Ada Lovelace");
  assert.equal(contactDisplayName({ firstName: "Ada", lastName: "Lovelace" }), "Ada Lovelace");
  assert.equal(contactDisplayName({ email: "ada@nte.test" }), "ada@nte.test");
});

test("composite contact ids round-trip", function () {
  const id = encodeCompositeContactId(["C1", "a@b.com", "Ada"]);
  assert.equal(decodeCompositeContactId(id)?.join("|"), "C1|a@b.com|Ada");
  assert.equal(decodeCompositeContactId("nope"), null);
});

test("shapeContact builds account deep link from nte_customer_id", function () {
  const contact = shapeContact(
    {
      PARTY_TYPE: "vendor",
      CONTACT_TYPE: "AP",
      IS_PRIMARY_EMAIL: true,
      DONT_SEND_MASS_MAIL: true,
      FIRST_NAME: "Ada",
      LAST_NAME: "Lovelace",
      EMAIL: "ada@nte.test",
      PHONE: "555-0100",
      NTE_CUSTOMER_ID: "YB-1001",
    },
    mapContactColumns([
      { name: "PARTY_TYPE" },
      { name: "CONTACT_TYPE" },
      { name: "IS_PRIMARY_EMAIL" },
      { name: "DONT_SEND_MASS_MAIL" },
      { name: "FIRST_NAME" },
      { name: "LAST_NAME" },
      { name: "EMAIL" },
      { name: "PHONE" },
      { name: "NTE_CUSTOMER_ID" },
    ])
  );
  assert.equal(contact.name, "Ada Lovelace");
  assert.equal(contact.partyType, "vendor");
  assert.equal(contact.email, "ada@nte.test");
  assert.equal(contact.nteCustomerId, "YB-1001");
  assert.equal(contact.accountHref, "/crm/accounts/YB-1001");
  assert.equal(contact.accountName, "");
  assert.equal(contact.contactType, "AP");
  assert.equal(contact.isPrimaryEmail, true);
  assert.equal(contact.dontSendMassMail, true);
  assert.equal(contact.emailSource, "inform");
  assert.equal(contact.phoneSource, "inform");
  assert.equal(contact.titleSource, "inform");
});

test("shapeContact reads joined account_name from nte_customer", function () {
  const contact = shapeContact(
    {
      FIRST_NAME: "Jane",
      LAST_NAME: "Doe",
      NTE_CUSTOMER_ID: "YB-1001",
      account_name: "Acme Corp",
    },
    mapContactColumns([{ name: "FIRST_NAME" }, { name: "LAST_NAME" }, { name: "NTE_CUSTOMER_ID" }])
  );
  assert.equal(contact.name, "Jane Doe");
  assert.equal(contact.accountName, "Acme Corp");
  assert.equal(contactPrimaryLine(contact), "Jane Doe · Acme Corp");
});

test("pickCustomerAccountTable prefers public.nte_customer", function () {
  const picked = pickCustomerAccountTable([
    { schema: "public", name: "nte_customers", type: "BASE TABLE" },
    { schema: "public", name: "nte_customer", type: "BASE TABLE" },
    { schema: "public", name: "NTE_CUSTOMER", type: "BASE TABLE" },
  ]);
  assert.equal(picked && picked.name, "nte_customer");
  const upper = pickCustomerAccountTable([{ schema: "public", name: "NTE_CUSTOMER", type: "BASE TABLE" }]);
  assert.equal(upper && upper.name, "NTE_CUSTOMER");
  const plural = pickCustomerAccountTable([{ schema: "public", name: "nte_customers", type: "BASE TABLE" }]);
  assert.equal(plural && plural.name, "nte_customers");
});

test("pickCustomerAccountColumns matches Accounts name/id candidates", function () {
  const mapped = pickCustomerAccountColumns([
    { name: "id" },
    { name: "name" },
    { name: "account_number" },
  ]);
  assert.equal(mapped && mapped.id, "id");
  assert.equal(mapped && mapped.name, "name");
  assert.equal(mapped && mapped.tenantId, null);
  const inform = pickCustomerAccountColumns([{ name: "NTE_CUSTOMER_ID" }, { name: "CUST_NM" }]);
  assert.equal(inform && inform.id, "NTE_CUSTOMER_ID");
  assert.equal(inform && inform.name, "CUST_NM");
});

test("bindContactTenantAnySql binds matchers and does not concatenate tenant ids", function () {
  const params: unknown[] = ["contact-1"];
  const sql = bindContactTenantAnySql(
    { tenantId: "tenant_id", nteCustomerId: "nte_customer_id" },
    CRM_YB_TENANT_ID,
    CRM_YB_COMPANY_TAG,
    params,
    2
  );
  assert.equal(sql, 'TRIM("tenant_id"::text) = ANY($2::text[])');
  assert.deepEqual(params, ["contact-1", [CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
  assert.doesNotMatch(String(sql || ""), new RegExp(CRM_YB_TENANT_ID));
  const closedParams: unknown[] = [];
  assert.equal(
    bindContactTenantAnySql({ nteCustomerId: "nte_customer_id" }, CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG, closedParams, 1),
    "FALSE"
  );
  assert.deepEqual(closedParams, []);
});

test("contact list COUNT and partyTypes SQL bind tenant ANY and fail closed without a tenant column", function () {
  const countParams: unknown[] = [];
  const countSql = contactListCountSql(
    '"public"."nte_contacts"',
    "TRUE",
    { tenantId: "tenant_id", nteCustomerId: "nte_customer_id" },
    CRM_YB_TENANT_ID,
    CRM_YB_COMPANY_TAG,
    countParams
  );
  assert.match(
    countSql,
    /SELECT COUNT\(\*\)::int AS n FROM "public"\."nte_contacts" WHERE TRUE AND TRIM\("tenant_id"::text\) = ANY\(\$1::text\[\]\)/
  );
  assert.deepEqual(countParams, [[CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
  assert.doesNotMatch(countSql, new RegExp(CRM_YB_TENANT_ID));
  assert.doesNotMatch(countSql, /'yb'/i);

  const typeParams: unknown[] = [];
  const typeSql = contactListPartyTypesSql(
    '"public"."nte_contacts"',
    { partyType: "party_type", tenantId: "tenant_id", nteCustomerId: "nte_customer_id" },
    CRM_YB_TENANT_ID,
    CRM_YB_COMPANY_TAG,
    typeParams
  );
  assert.match(typeSql, /TRIM\("party_type"::text\) AS party_type/);
  assert.match(typeSql, /AND TRIM\("tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.deepEqual(typeParams, [[CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
  assert.doesNotMatch(typeSql, new RegExp(CRM_YB_TENANT_ID));
  assert.doesNotMatch(typeSql, /'yb'/i);

  const closedCountParams: unknown[] = [];
  const closedCount = contactListCountSql(
    '"public"."nte_contacts"',
    "TRUE",
    { nteCustomerId: "nte_customer_id" },
    CRM_YB_TENANT_ID,
    CRM_YB_COMPANY_TAG,
    closedCountParams
  );
  assert.match(closedCount, /WHERE TRUE AND FALSE/);
  assert.deepEqual(closedCountParams, []);

  const closedTypeParams: unknown[] = [];
  const closedTypes = contactListPartyTypesSql(
    '"public"."nte_contacts"',
    { partyType: "party_type", nteCustomerId: "nte_customer_id" },
    CRM_YB_TENANT_ID,
    CRM_YB_COMPANY_TAG,
    closedTypeParams
  );
  assert.match(closedTypes, /AND FALSE AND NULLIF/);
  assert.deepEqual(closedTypeParams, []);
});

test("contact list COUNT binds tenant ANY at $k+1 when where.params are pre-seeded", function () {
  const countParams: unknown[] = ["%ada%", "AP"];
  const countSql = contactListCountSql(
    '"public"."nte_contacts"',
    "name ILIKE $1 AND contact_type = $2",
    { tenantId: "tenant_id", nteCustomerId: "nte_customer_id" },
    CRM_YB_TENANT_ID,
    CRM_YB_COMPANY_TAG,
    countParams
  );
  assert.match(
    countSql,
    /WHERE name ILIKE \$1 AND contact_type = \$2 AND TRIM\("tenant_id"::text\) = ANY\(\$3::text\[\]\)/
  );
  assert.doesNotMatch(countSql, /ANY\(\$1::text\[\]\)/);
  assert.doesNotMatch(countSql, /ANY\(\$2::text\[\]\)/);
  assert.deepEqual(countParams, ["%ada%", "AP", [CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
  assert.doesNotMatch(countSql, new RegExp(CRM_YB_TENANT_ID));
  assert.doesNotMatch(countSql, /'yb'/i);
});

test("contact meta helpers throw Pick one tenant on empty tags", function () {
  const map = { tenantId: "tenant_id", nteCustomerId: "nte_customer_id" };
  function isPickOne(e: unknown) {
    return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
  }

  const bindParams: unknown[] = ["pre"];
  assert.throws(function () {
    bindContactTenantAnySql(map, "", null, bindParams, bindParams.length + 1);
  }, isPickOne);
  assert.deepEqual(bindParams, ["pre"]);
  assert.throws(function () {
    bindContactTenantAnySql(map, "   ", "   ", [], 1);
  }, isPickOne);

  const countParams: unknown[] = ["%ada%"];
  assert.throws(function () {
    contactListCountSql('"public"."nte_contacts"', "TRUE", map, "", null, countParams);
  }, isPickOne);
  assert.deepEqual(countParams, ["%ada%"]);

  const typeParams: unknown[] = [];
  assert.throws(function () {
    contactListPartyTypesSql(
      '"public"."nte_contacts"',
      { partyType: "party_type", tenantId: "tenant_id", nteCustomerId: "nte_customer_id" },
      "",
      undefined,
      typeParams
    );
  }, isPickOne);
  assert.deepEqual(typeParams, []);

  const anyParams: unknown[] = [];
  assert.throws(function () {
    contactTenantAnySql(map, [], anyParams, 1);
  }, isPickOne);
  assert.deepEqual(anyParams, []);

  assert.throws(function () {
    wrapWithAccountName("SELECT 1", map, null, "subquery", undefined, {
      tenantId: "",
      companyTag: null,
      params: [],
    });
  }, isPickOne);
});

test("wrapWithAccountName left-joins customer name without rewriting filters", function () {
  const inner = 'SELECT * FROM "public"."nte_contacts" WHERE TRUE LIMIT $1';
  const join = { schema: "public", table: "nte_customer", id: "id", name: "name", tenantId: "tenant_id" };
  const map = { nteCustomerId: "nte_customer_id", tenantId: "tenant_id" };
  const tenant = { tenantId: CRM_YB_TENANT_ID, companyTag: CRM_YB_COMPANY_TAG, params: [] as unknown[] };
  const wrapped = wrapWithAccountName(inner, map, join, "subquery", undefined, tenant);
  assert.match(wrapped, /account_name/);
  assert.match(wrapped, /LEFT JOIN "public"\."nte_customer"/);
  assert.match(wrapped, /nte_customer_id/);
  assert.match(wrapped, /TRIM\(c\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.match(wrapped, /TRIM\(t\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.match(wrapped, /LEFT JOIN[\s\S]* WHERE TRIM\(t\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.doesNotMatch(wrapped, new RegExp(CRM_YB_TENANT_ID));
  assert.doesNotMatch(wrapped, /'yb'/i);
  assert.deepEqual(tenant.params, [[CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
  const missingJoinParams: unknown[] = [];
  const missingJoin = wrapWithAccountName(inner, map, null, "subquery", undefined, {
    tenantId: CRM_YB_TENANT_ID,
    companyTag: CRM_YB_COMPANY_TAG,
    params: missingJoinParams,
  });
  assert.notEqual(missingJoin, inner);
  assert.match(missingJoin, /SELECT t\.\* FROM \(/);
  assert.match(missingJoin, / WHERE TRIM\(t\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.doesNotMatch(missingJoin, new RegExp(CRM_YB_TENANT_ID));
  assert.deepEqual(missingJoinParams, [[CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
  const missingJoinClosedParams: unknown[] = [];
  const missingJoinClosed = wrapWithAccountName(
    inner,
    { nteCustomerId: "nte_customer_id" },
    null,
    "subquery",
    undefined,
    {
      tenantId: CRM_YB_TENANT_ID,
      companyTag: CRM_YB_COMPANY_TAG,
      params: missingJoinClosedParams,
    }
  );
  assert.notEqual(missingJoinClosed, inner);
  assert.match(missingJoinClosed, / WHERE FALSE/);
  assert.deepEqual(missingJoinClosedParams, []);
  assert.throws(
    function () {
      wrapWithAccountName(inner, map, null);
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
    }
  );
  const cteParams: unknown[] = [];
  const cte = wrapWithAccountName("UPDATE t SET x = 1 RETURNING *", map, join, "cte", undefined, {
    tenantId: CRM_YB_TENANT_ID,
    companyTag: CRM_YB_COMPANY_TAG,
    params: cteParams,
  });
  assert.match(cte, /^WITH t AS \(/);
  assert.match(cte, /LEFT JOIN[\s\S]* WHERE TRIM\(t\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  const geoParams: unknown[] = [];
  const geo = wrapWithAccountName(
    inner,
    map,
    join,
    "subquery",
    [{ column: "ship_to_city", alias: "account_ship_to_city" }],
    { tenantId: CRM_YB_TENANT_ID, companyTag: CRM_YB_COMPANY_TAG, params: geoParams }
  );
  assert.match(geo, /account_ship_to_city/);
  assert.match(geo, /ship_to_city/);
  assert.throws(
    function () {
      wrapWithAccountName(inner, { nteCustomerId: "nte_customer_id" }, join);
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
    }
  );
  assert.throws(
    function () {
      wrapWithAccountName(
        inner,
        map,
        { schema: "public", table: "nte_customer", id: "id", name: "name", tenantId: null },
        "subquery",
        undefined,
        { tenantId: CRM_YB_TENANT_ID, params: [] }
      );
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
    }
  );
  const aliasParams: unknown[] = [];
  const aliased = wrapWithAccountName(
    inner,
    { nteCustomerId: "nte_customer_id", tenantId: "company_tag" },
    join,
    "subquery",
    undefined,
    { tenantId: CRM_YB_TENANT_ID, companyTag: CRM_YB_COMPANY_TAG, params: aliasParams }
  );
  assert.match(aliased, /TRIM\(t\."company_tag"::text\) = ANY\(\$1::text\[\]\)/);
  assert.match(aliased, /LEFT JOIN[\s\S]* WHERE TRIM\(t\."company_tag"::text\) = ANY\(\$1::text\[\]\)/);
  const noContactTenant: unknown[] = [];
  const skipped = wrapWithAccountName(
    inner,
    { nteCustomerId: "nte_customer_id" },
    join,
    "subquery",
    undefined,
    { tenantId: CRM_YB_TENANT_ID, companyTag: CRM_YB_COMPANY_TAG, params: noContactTenant }
  );
  assert.match(skipped, /TRIM\(c\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.match(skipped, / WHERE FALSE/);
  assert.doesNotMatch(skipped, /TRIM\(t\."(?:tenant_id|tenant|company_tag)"/);
  assert.deepEqual(noContactTenant, [[CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
});

test("by-id AND tenantSql is required on the wrapWithAccountName no-customer-join path", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const wrapSrc = readFileSync(join(here, "contactsSource.ts"), "utf8");
  const wrapFn = wrapSrc.slice(wrapSrc.indexOf("export function wrapWithAccountName"));
  assert.match(wrapFn, /if \(!join \|\| !map\.nteCustomerId\) \{/);
  assert.doesNotMatch(wrapFn, /if \(!join \|\| !map\.nteCustomerId\) return innerSql/);
  assert.match(wrapFn, /contactBoundTenantSql/);
  const contactsSrc = readFileSync(join(here, "contacts.ts"), "utf8");
  const byId = contactsSrc.slice(
    contactsSrc.indexOf("export async function loadCrmContact"),
    contactsSrc.indexOf("const composite = decodeCompositeContactId")
  );
  assert.match(byId, /tenantSql \? " AND " \+ tenantSql/);
  const map = { nteCustomerId: "nte_customer_id", tenantId: "tenant_id" };
  const byIdInner =
    'SELECT * FROM "public"."nte_contacts" WHERE TRIM("id"::text) = $1 AND ' +
    'lower(TRIM(COALESCE("party_type"::text, \'\'))) = \'customer\' AND TRIM("tenant_id"::text) = ANY($2::text[]) LIMIT 2';
  assert.match(byIdInner, /TRIM\("id"::text\) = \$1/);
  assert.match(byIdInner, /AND TRIM\("tenant_id"::text\) = ANY/);
  assert.throws(
    function () {
      wrapWithAccountName(byIdInner, map, null);
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
    }
  );
  const wrapParams: unknown[] = [];
  const wrapped = wrapWithAccountName(byIdInner, map, null, "subquery", undefined, {
    tenantId: CRM_YB_TENANT_ID,
    companyTag: CRM_YB_COMPANY_TAG,
    params: wrapParams,
  });
  assert.notEqual(wrapped, byIdInner);
  assert.match(wrapped, /SELECT t\.\* FROM \(/);
  assert.match(wrapped, / WHERE TRIM\(t\."tenant_id"::text\) = ANY\(\$1::text\[\]\)/);
  assert.match(wrapped, /TRIM\("id"::text\) = \$1/);
  assert.doesNotMatch(wrapped, new RegExp(CRM_YB_TENANT_ID));
  assert.deepEqual(wrapParams, [[CRM_YB_TENANT_ID, CRM_YB_COMPANY_TAG]]);
  const closedParams: unknown[] = [];
  const closed = wrapWithAccountName(
    byIdInner,
    { nteCustomerId: "nte_customer_id" },
    null,
    "subquery",
    undefined,
    {
      tenantId: CRM_YB_TENANT_ID,
      companyTag: CRM_YB_COMPANY_TAG,
      params: closedParams,
    }
  );
  assert.notEqual(closed, byIdInner);
  assert.match(closed, / WHERE FALSE/);
  assert.deepEqual(closedParams, []);
});

test("loadCrmContacts COUNT and partyTypes queries use tenant-scoped helpers", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "contacts.ts"), "utf8");
  const load = src.slice(
    src.indexOf("export async function loadCrmContacts("),
    src.indexOf("export async function loadCrmContact(")
  );
  assert.equal(load.split("contactListCountSql").length - 1, 2);
  assert.equal(load.split("contactListPartyTypesSql").length - 1, 2);
  assert.doesNotMatch(
    load,
    /SELECT COUNT\(\*\)::int AS n FROM " \+ rel \+ " WHERE " \+ where\.sql/
  );
});

test("loadCrmContact and hygiene updates forward companyTag into the account join", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "contacts.ts"), "utf8");
  const load = src.slice(src.indexOf("export async function loadCrmContact"));
  const hygiene = src.slice(src.indexOf("export async function updateCrmContactHygiene"));
  const update = src.slice(src.indexOf("export async function updateCrmContact"));
  assert.match(load, /bindContactTenantAnySql/);
  assert.match(load, /companyTag: companyTag/);
  assert.match(hygiene, /bindContactTenantAnySql|contactWhereSql/);
  assert.match(hygiene, /companyTag: opts && opts\.companyTag/);
  assert.match(update, /updateCrmContactHygiene\([\s\S]*companyTag: opts\.companyTag/);
  assert.match(update, /loadCrmContact\([\s\S]*companyTag: opts\.companyTag/);
  const api = readFileSync(join(here, "../../api/crm/contacts/[id]/route.ts"), "utf8");
  const listApi = readFileSync(join(here, "../../api/crm/contacts/route.ts"), "utf8");
  assert.match(api, /loadCrmContact\([\s\S]*companyTag: gated\.companyTag/);
  assert.match(api, /updateCrmContact\([\s\S]*companyTag: gated\.companyTag/);
  const wrap = update.slice(update.indexOf("upsertContactOverride"), update.indexOf("const reloaded"));
  assert.match(wrap, /rethrowContactProfileWrite/);
  assert.doesNotMatch(wrap, /throw new ContactHygieneWriteError/);
  assert.match(hygiene, /return wrapCrmDb\("public\.nte_contacts"/);
  assert.match(hygiene, /inform: true/);
  const hygieneOpen = hygiene.indexOf("return wrapCrmDb");
  const hygieneUpdate = hygiene.indexOf("UPDATE ");
  const hygieneClose = hygiene.indexOf("}, { inform: true }");
  assert.ok(hygieneOpen >= 0 && hygieneUpdate > hygieneOpen && hygieneClose > hygieneUpdate);
  assert.doesNotMatch(listApi, /error: e\.message/);
  assert.doesNotMatch(api, /error: e\.message/);
  assert.match(listApi, /crmContactsHttpResponse/);
  assert.match(api, /crmContactsHttpResponse/);
});

test("contact profile write wrap uses generic copy and strips SQL from setup throws", function () {
  const sentinel = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
  try {
    rethrowContactProfileWrite(new Error("unique_violation deadlock"));
    assert.fail("expected generic throw");
  } catch (e) {
    assert.equal((e as Error).message, CONTACT_PROFILE_WRITE_PUBLIC);
    assert.equal(String((e as Error).message).indexOf("unique_violation") < 0, true);
  }
  try {
    rethrowContactProfileWrite(new Error(sentinel));
    assert.fail("expected setup throw");
  } catch (e) {
    assert.equal((e as Error).message, CONTACT_OVERRIDE_SETUP_ERROR);
    assert.equal(String((e as Error).message).indexOf("zz_sentinel_c") < 0, true);
    assert.equal(String((e as Error).message).indexOf("does not exist") < 0, true);
  }
});

test("contact primary line puts account name beside contact name", function () {
  assert.equal(contactPrimaryLine({ name: "Jane Doe", accountName: "Acme Corp" }), "Jane Doe · Acme Corp");
  assert.equal(contactAccountLabel({ accountName: "", nteCustomerId: "YB-1001" }), "YB-1001");
  assert.equal(contactAccountLabel({ accountName: "", nteCustomerId: "11111111-1111-4111-8111-111111111111" }), "");
  assert.equal(contactPrimaryLine({ name: "Jane Doe" }), "Jane Doe");
});

test("normalizeCrmContact keeps joined accountName for the list client", function () {
  const contact = normalizeCrmContact({
    id: "c1",
    name: "Jane Doe",
    nteCustomerId: "YB-1001",
    accountName: "Acme Corp",
    accountHref: "/crm/accounts/YB-1001",
    dontSendMassMail: false,
    geoLabel: "Brooklyn, NY 11230",
    distanceMiles: 4.1,
  });
  assert.equal(contact && contact.accountName, "Acme Corp");
  assert.equal(contact && contactPrimaryLine(contact), "Jane Doe · Acme Corp");
  assert.equal(contact && contact.geoLabel, "Brooklyn, NY 11230");
  assert.equal(contact && contact.distanceMiles, 4.1);
  assert.equal(contact && contact.emailSource, "inform");
  const overridden = normalizeCrmContact({
    id: "c1",
    name: "Jane Doe",
    email: "buyer@acme.test",
    emailSource: "override",
  });
  assert.equal(overridden && overridden.email, "buyer@acme.test");
  assert.equal(overridden && overridden.emailSource, "override");
});

test("parseContactCreate requires name and accepts B3 hygiene + account link", function () {
  assert.equal(isContactCreateParseError(parseContactCreate({})), true);
  const parsed = parseContactCreate({
    name: "Jane Doe",
    email: "jane@acme.test",
    phone: "555-0100",
    type: "AP",
    nteCustomerId: "YB-1001",
    isPrimaryEmail: true,
    dontSendMassMail: true,
  });
  assert.equal(isContactCreateParseError(parsed), false);
  if (isContactCreateParseError(parsed)) return;
  assert.equal(parsed.name, "Jane Doe");
  assert.equal(parsed.firstName, "Jane");
  assert.equal(parsed.lastName, "Doe");
  assert.equal(parsed.contactType, "AP");
  assert.equal(parsed.nteCustomerId, "YB-1001");
  assert.equal(parsed.isPrimaryEmail, true);
  assert.equal(parsed.dontSendMassMail, true);
  assert.equal(parsed.partyType, CRM_CONTACT_CUSTOMER_PARTY);
  assert.equal(splitContactName("Ada Lovelace Byron").lastName, "Lovelace Byron");
  const badType = parseContactCreate({ name: "Jane", contactType: "vendor" });
  assert.equal(isContactCreateParseError(badType), true);
  const vendorParty = parseContactCreate({ name: "Jane Doe", partyType: "vendor" });
  assert.equal(isContactCreateParseError(vendorParty), false);
  if (!isContactCreateParseError(vendorParty)) {
    assert.equal(vendorParty.partyType, CRM_CONTACT_CUSTOMER_PARTY);
  }
});

test("contact.created is the CRM audit event_type for + Contact", function () {
  assert.equal(CRM_CONTACT_CREATED_EVENT_TYPE, "contact.created");
});

test("CRM_DATABASE_URL is required and must not equal BI DATABASE_URL", function () {
  assert.throws(function () {
    crmContactsDatabaseUrlFromEnv({});
  }, /CRM_DATABASE_URL is not set/);
  assert.throws(function () {
    crmContactsDatabaseUrlFromEnv({
      CRM_DATABASE_URL: "postgresql://crm",
      DATABASE_URL: "postgresql://crm",
    });
  }, /not DATABASE_URL/);
  assert.equal(
    crmContactsDatabaseUrlFromEnv({
      CRM_DATABASE_URL: "postgresql://crm",
      DATABASE_URL: "postgresql://bi",
    }),
    "postgresql://crm"
  );
});

test("account and contact routes stay on Coder 3 / Coder 4 contracts", function () {
  assert.equal(crmAccountHref("1001"), "/crm/accounts/1001");
  assert.equal(crmAccountHref("Acme / East"), "/crm/accounts/Acme%20%2F%20East");
  assert.equal(crmAccountHref("  "), null);
  assert.equal(crmContactDetailHref("c1"), "/crm/contacts?id=c1");
  assert.equal(crmContactsByAccountHref("YB-1001"), "/crm/contacts?nteCustomerId=YB-1001");
  assert.equal(crmContactsApiHref("c1"), "/api/crm/contacts/c1");
  assert.equal(contactAccountHref({ nteCustomerId: "YB-1001" }), "/crm/accounts/YB-1001");
});

test("parseContactFilters drops vendor party_type and keeps customer-only", function () {
  const filters = parseContactFilters(
    new URLSearchParams(
      "party_type=vendor&contactType=AP&name=Ada&email=ada@nte.test&nteCustomerId=YB-1001&page=2&pageSize=25"
    )
  );
  assert.equal(filters.partyType, "");
  assert.equal(filters.contactType, "AP");
  assert.equal(filters.name, "Ada");
  assert.equal(filters.email, "ada@nte.test");
  assert.equal(filters.nteCustomerId, "YB-1001");
  assert.equal(filters.page, 2);
  assert.equal(filters.pageSize, 25);
  assert.equal(filters.lite, false);
  assert.equal(filters.meta, false);
  assert.equal(filters.near, false);
  assert.equal(filters.origin, null);
  assert.equal(likePattern("a%b"), "%a\\%b%");
  const customer = parseContactFilters(new URLSearchParams("partyType=customer"));
  assert.equal(customer.partyType, CRM_CONTACT_CUSTOMER_PARTY);
});

test("parseContactFilters reads Near me origin only with sort=near", function () {
  const near = parseContactFilters(new URLSearchParams("sort=near&lat=40.7&lng=-74"));
  assert.equal(near.near, true);
  assert.deepEqual(near.origin, { lat: 40.7, lng: -74 });
  const denied = parseContactFilters(new URLSearchParams("sort=near"));
  assert.equal(denied.near, false);
});

test("parseContactFilters accepts nte_customer_id alias for Account deep-link", function () {
  const filters = parseContactFilters(new URLSearchParams("nte_customer_id=YB-42"));
  assert.equal(filters.nteCustomerId, "YB-42");
});

test("parseContactFilters lite and meta skip full-book flags", function () {
  const lite = parseContactFilters(new URLSearchParams("lite=1"));
  assert.equal(lite.lite, true);
  assert.equal(lite.meta, false);
  const meta = parseContactFilters(new URLSearchParams("meta=true"));
  assert.equal(meta.meta, true);
  assert.equal(meta.lite, false);
});

test("parseContactFilters keeps contactType off party_type", function () {
  const ignored = parseContactFilters(new URLSearchParams("party_type=vendor&contactType=customer"));
  assert.equal(ignored.partyType, "");
  assert.equal(ignored.contactType, "");
  const remit = parseContactFilters(new URLSearchParams("contact_type=Remit"));
  assert.equal(remit.contactType, "Remit");
  assert.equal(remit.partyType, "");
});

test("contactCustomerOnlySql hard-filters party_type = customer", function () {
  assert.equal(isCrmCustomerPartyType("Customer"), true);
  assert.equal(isCrmCustomerPartyType(CRM_CONTACT_VENDOR_PARTY), false);
  const sql = contactCustomerOnlySql({ partyType: "party_type" });
  assert.match(sql, /party_type/);
  assert.match(sql, /customer/);
  assert.doesNotMatch(sql, /vendor/);
  assert.equal(contactCustomerOnlySql({}), "TRUE");
  const near = andContactCustomerOnlySql({ partyType: "PARTY_TYPE" }, "TRUE");
  assert.match(near, /PARTY_TYPE/);
  assert.match(near, /customer/);
  const withId = andContactCustomerOnlySql({ partyType: "party_type" }, 'TRIM("id"::text) = $1');
  assert.match(withId, /id/);
  assert.match(withId, /customer/);
});
