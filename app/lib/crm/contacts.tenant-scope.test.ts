import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextResponse } from "next/server";
import { OPPORTUNITY_CONTACT_MISSING_ERROR } from "./accountOpportunities";
import { encodeCompositeContactId } from "./contactsSource";
import { CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "./accountsRoutes";

const here = dirname(fileURLToPath(import.meta.url));

const MG_TENANT_ID = "22222222-2222-2222-2222-222222222222";
const MG_TAG = "mg";
const YB_CONTACT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MG_CONTACT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const YB_UUID_CONTACT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MISSING_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";

const CONTACT_COL_NAMES = [
  "id",
  "party_type",
  "contact_type",
  "is_primary_email",
  "dont_send_mass_mail",
  "name",
  "first_name",
  "last_name",
  "email",
  "phone",
  "title",
  "nte_customer_id",
  "tenant_id",
  "address",
  "mobile",
];

function infoColumns(table: string, names: string[]): Record<string, unknown>[] {
  return names.map(function (name) {
    return {
      table_schema: "public",
      table_name: table,
      column_name: name,
      data_type: name === "id" || name === "is_primary_email" || name === "dont_send_mass_mail" ? "text" : "text",
      column_default: name === "id" ? "gen_random_uuid()" : "",
    };
  });
}

const CONTACT_COLUMNS = infoColumns("nte_contacts", CONTACT_COL_NAMES);
const CUSTOMER_COLUMNS = infoColumns("nte_customer", ["id", "name", "tenant_id"]);

function ybSeed(): Record<string, unknown> {
  return {
    id: YB_CONTACT_ID,
    party_type: "customer",
    contact_type: "AP",
    is_primary_email: true,
    dont_send_mass_mail: false,
    name: "YB Person",
    first_name: "YB",
    last_name: "Person",
    email: "yb@example.test",
    phone: "555-0100",
    title: "Buyer",
    nte_customer_id: "yb-acct-1",
    tenant_id: "yb",
    address: "1 YB Street",
    mobile: "555-0199",
  };
}

function mgSeed(): Record<string, unknown> {
  return {
    id: MG_CONTACT_ID,
    party_type: "customer",
    contact_type: "Buyer",
    is_primary_email: false,
    dont_send_mass_mail: true,
    name: "MG Person",
    first_name: "MG",
    last_name: "Person",
    email: "mg@example.test",
    phone: "555-0200",
    title: "AP",
    nte_customer_id: "mg-acct-1",
    tenant_id: "mg",
    address: "1 MG Street",
    mobile: "555-0299",
  };
}

function ybUuidSeed(): Record<string, unknown> {
  return {
    id: YB_UUID_CONTACT_ID,
    party_type: "customer",
    contact_type: "AP",
    is_primary_email: true,
    dont_send_mass_mail: false,
    name: "YB UUID Person",
    first_name: "YB",
    last_name: "UUID",
    email: "yb-uuid@example.test",
    phone: "555-0300",
    title: "Buyer",
    nte_customer_id: "yb-acct-uuid",
    tenant_id: CRM_YB_TENANT_ID,
    address: "2 YB Street",
    mobile: "555-0399",
  };
}

type SqlCall = { text: string; values: unknown[] };
type UpdateAttempt = { id: string; applied: boolean; text: string; values: unknown[] };

const crmCalls: SqlCall[] = [];
const updateAttempts: UpdateAttempt[] = [];
const overrideInserts: { tenantId: unknown; contactId: unknown; values: unknown[] }[] = [];
let contactsStore: Record<string, Record<string, unknown>> = {};

const gate = {
  isMaster: false,
  tenantId: MG_TENANT_ID,
  companyTag: MG_TAG,
  userId: "user-mg",
  username: "mg-user",
  role: "salesperson" as const,
};

function seedStore() {
  contactsStore = {
    [YB_CONTACT_ID]: ybSeed(),
    [MG_CONTACT_ID]: mgSeed(),
    [YB_UUID_CONTACT_ID]: ybUuidSeed(),
  };
}

function tenantAnyInWhere(sql: string, params: unknown[]): string[] | null {
  const re = /TRIM\((?:[A-Za-z]+\.)?"(?:tenant_id|tenant|company_tag)"::text\) = ANY\(\$(\d+)::text\[\]\)/g;
  let found: string[] | null = null;
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    const before = sql.slice(0, match.index).toUpperCase();
    const whereAt = before.lastIndexOf(" WHERE ");
    const onAt = before.lastIndexOf(" ON ");
    if (whereAt > onAt) {
      const val = params[Number(match[1]) - 1];
      if (Array.isArray(val)) found = val.map(String);
    }
  }
  return found;
}

function contactMatchesTenant(contact: Record<string, unknown>, matchers: string[] | null): boolean {
  if (!matchers) return true;
  const values = [String(contact.tenant_id || "")];
  for (let i = 0; i < matchers.length; i++) {
    if (values.indexOf(String(matchers[i])) >= 0) return true;
  }
  return false;
}

function idFromSql(sql: string, params: unknown[]): string {
  const match = sql.match(/TRIM\("id"::text\) = \$(\d+)/);
  if (!match) return "";
  return String(params[Number(match[1]) - 1] || "");
}

function isYbTenant(tenantId: unknown): boolean {
  const value = String(tenantId || "");
  return value === "yb" || value === CRM_YB_TENANT_ID;
}

function withAccountName(row: Record<string, unknown>, sql: string): Record<string, unknown> {
  const out = { ...row };
  if (/LEFT JOIN/i.test(sql)) {
    out.account_name = isYbTenant(row.tenant_id) ? "YB Co" : "MG Co";
  }
  return out;
}

function matchComposite(sql: string, params: unknown[]): Record<string, unknown> | null {
  const re = /COALESCE\(TRIM\("([^"]+)"::text\), ''\) = \$(\d+)/g;
  const clauses: { col: string; value: string }[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    clauses.push({ col: match[1], value: String(params[Number(match[2]) - 1] || "") });
  }
  if (!clauses.length) return null;
  const ids = Object.keys(contactsStore);
  for (let i = 0; i < ids.length; i++) {
    const contact = contactsStore[ids[i]];
    let ok = true;
    for (let c = 0; c < clauses.length; c++) {
      if (String(contact[clauses[c].col] || "").trim() !== clauses[c].value) {
        ok = false;
        break;
      }
    }
    if (ok) return contact;
  }
  return null;
}

function findContact(sql: string, params: unknown[]): Record<string, unknown> | null {
  const id = idFromSql(sql, params);
  if (id && contactsStore[id]) return contactsStore[id];
  return matchComposite(sql, params);
}

function applySets(
  row: Record<string, unknown>,
  sql: string,
  params: unknown[]
): Record<string, unknown> {
  const setPart = sql.match(/SET\s+([\s\S]*?)\s+WHERE/i);
  if (!setPart) return { ...row };
  const next = { ...row };
  const assigns = setPart[1].split(",");
  for (let i = 0; i < assigns.length; i++) {
    const assign = assigns[i].trim().match(/^"([^"]+)"\s*=\s*\$(\d+)$/);
    if (assign) next[assign[1]] = params[Number(assign[2]) - 1];
  }
  return next;
}

function sqlFailClosed(sql: string): boolean {
  return /\bWHERE FALSE\b/i.test(sql) || /\bAND FALSE\b/i.test(sql);
}

function handleUpdate(sql: string, params: unknown[]): Record<string, unknown>[] {
  if (sqlFailClosed(sql)) {
    updateAttempts.push({ id: idFromSql(sql, params), applied: false, text: sql, values: params });
    return [];
  }
  const contact = findContact(sql, params);
  const id = contact ? String(contact.id) : idFromSql(sql, params);
  if (!contact) {
    updateAttempts.push({ id: id, applied: false, text: sql, values: params });
    return [];
  }
  const matchers = tenantAnyInWhere(sql, params);
  if (!contactMatchesTenant(contact, matchers)) {
    updateAttempts.push({ id: id, applied: false, text: sql, values: params });
    return [];
  }
  const next = applySets(contact, sql, params);
  contactsStore[id] = next;
  updateAttempts.push({ id: id, applied: true, text: sql, values: params });
  return [withAccountName(next, sql)];
}

function handleSelect(sql: string, params: unknown[]): Record<string, unknown>[] {
  if (sqlFailClosed(sql)) return [];
  const contact = findContact(sql, params);
  if (!contact) return [];
  const matchers = tenantAnyInWhere(sql, params);
  if (!contactMatchesTenant(contact, matchers)) return [];
  return [withAccountName(contact, sql)];
}

function handleCrmQuery(text: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  crmCalls.push({ text: text, values: params });
  if (/information_schema\.columns/i.test(text)) {
    const table = String(params[1] || "");
    if (table === "nte_contacts") return Promise.resolve(CONTACT_COLUMNS);
    if (table === "nte_customer") return Promise.resolve(CUSTOMER_COLUMNS);
    return Promise.resolve([]);
  }
  if (/information_schema\.tables/i.test(text)) {
    return Promise.resolve([{ table_schema: "public", table_name: "nte_customer", table_type: "BASE TABLE" }]);
  }
  if (/UPDATE\s+"public"\."nte_contacts"/i.test(text)) {
    return Promise.resolve(handleUpdate(text, params));
  }
  if (/nte_contacts/i.test(text)) {
    return Promise.resolve(handleSelect(text, params));
  }
  return Promise.resolve([]);
}

function createCrmSql() {
  const sql: {
    (query: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
    query: (query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
  } = function (query: string, params?: unknown[]) {
    return handleCrmQuery(query, params || []);
  } as typeof sql;
  sql.query = function (query: string, params?: unknown[]) {
    return handleCrmQuery(query, params || []);
  };
  return sql;
}

function createBiSql() {
  const sql = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const text = typeof strings === "string" ? strings : Array.from(strings).join("?");
    if (/INSERT INTO public\.crm_contact_overrides/i.test(text)) {
      overrideInserts.push({ tenantId: values[0], contactId: values[1], values: values });
    }
    return Promise.resolve([]);
  };
  return sql;
}

mock.module(new URL("./contactsDb.ts", import.meta.url).href, {
  namedExports: {
    getContactsSql: createCrmSql,
    crmContactsDatabaseUrlFromEnv: function () {
      return "postgresql://crm";
    },
  },
});

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: createBiSql,
    parseYearMonth: function () {
      return null;
    },
  },
});

mock.module(new URL("./accountsAuth.ts", import.meta.url).href, {
  namedExports: {
    requireCrmAccountsApi: async function () {
      return {
        ok: true,
        tenantId: gate.tenantId,
        companyTag: gate.companyTag,
        userId: gate.userId,
        username: gate.username,
        isMaster: gate.isMaster,
        scope: { role: gate.role, salesmanKeys: ["H"], customerNums: ["1001"] },
      };
    },
  },
});

mock.module(new URL("../demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
    sessionDemoEnabled: async function () {
      return false;
    },
    isDemoSession: async function () {
      return false;
    },
  },
});

let loadCrmContact: typeof import("./contacts").loadCrmContact;
let updateCrmContact: typeof import("./contacts").updateCrmContact;
let updateCrmContactHygiene: typeof import("./contacts").updateCrmContactHygiene;
let ContactHygieneWriteError: typeof import("./contacts").ContactHygieneWriteError;
let resetContactOverridesForTests: typeof import("./contactOverrides").resetContactOverridesForTests;
let assertOpportunityContactOnAccount: typeof import("./opportunityContactGuard").assertOpportunityContactOnAccount;
let stampTodaySalespersonLabels: typeof import("./activitiesMvp").stampTodaySalespersonLabels;
let GET_ID: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let PATCH_ID: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;

before(async function () {
  const contacts = await import("./contacts.ts");
  loadCrmContact = contacts.loadCrmContact;
  updateCrmContact = contacts.updateCrmContact;
  updateCrmContactHygiene = contacts.updateCrmContactHygiene;
  ContactHygieneWriteError = contacts.ContactHygieneWriteError;
  const overrides = await import("./contactOverrides.ts");
  resetContactOverridesForTests = overrides.resetContactOverridesForTests;
  const guard = await import("./opportunityContactGuard.ts");
  assertOpportunityContactOnAccount = guard.assertOpportunityContactOnAccount;
  const today = await import("./activitiesMvp.ts");
  stampTodaySalespersonLabels = today.stampTodaySalespersonLabels;
  const route = await import("../../api/crm/contacts/[id]/route.ts");
  GET_ID = route.GET;
  PATCH_ID = route.PATCH;
});

afterEach(function () {
  seedStore();
  crmCalls.length = 0;
  updateAttempts.length = 0;
  overrideInserts.length = 0;
  resetContactOverridesForTests();
  gate.isMaster = false;
  gate.tenantId = MG_TENANT_ID;
  gate.companyTag = MG_TAG;
  gate.role = "salesperson";
});

seedStore();

function mgOpts() {
  return { tenantId: MG_TENANT_ID, companyTag: MG_TAG };
}

function masterMgGate() {
  gate.isMaster = true;
  gate.tenantId = MG_TENANT_ID;
  gate.companyTag = MG_TAG;
  gate.role = "master";
}

async function getRoute(id: string) {
  return GET_ID(new Request("http://local.test/api/crm/contacts/" + id), { params: { id: id } });
}

async function patchRoute(id: string, body: unknown) {
  return PATCH_ID(
    new Request("http://local.test/api/crm/contacts/" + id, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: { id: id } }
  );
}

function ybUnchanged() {
  assert.deepEqual(contactsStore[YB_CONTACT_ID], ybSeed());
  assert.deepEqual(contactsStore[YB_UUID_CONTACT_ID], ybUuidSeed());
}

function ybCompositeId() {
  return encodeCompositeContactId(["yb-acct-1", "yb@example.test", "YB Person", "YB", "Person", "555-0100"]);
}

function mgCompositeId() {
  return encodeCompositeContactId(["mg-acct-1", "mg@example.test", "MG Person", "MG", "Person", "555-0200"]);
}

function missingCompositeId() {
  return encodeCompositeContactId(["no-acct", "gone@example.test", "Gone", "Gone", "Person", "000"]);
}

function issuedContactUpdate() {
  for (let i = 0; i < crmCalls.length; i++) {
    if (/UPDATE\s+"public"\."nte_contacts"/i.test(crmCalls[i].text)) return crmCalls[i];
  }
  return null;
}

function noContactWrites() {
  assert.equal(overrideInserts.length, 0);
  assert.equal(updateAttempts.length, 0);
  assert.equal(issuedContactUpdate(), null);
}

function contactSqlHasTenantWhere() {
  for (let i = 0; i < crmCalls.length; i++) {
    const sql = crmCalls[i].text;
    if (/information_schema/i.test(sql)) continue;
    if (!/nte_contacts/i.test(sql)) continue;
    if (tenantAnyInWhere(sql, crmCalls[i].values)) return true;
  }
  return false;
}

test("wrapWithAccountName generated SQL puts tenant matchers in WHERE, not only the LEFT JOIN", function () {
  const src = readFileSync(join(here, "contactsSource.ts"), "utf8");
  const wrap = src.slice(src.indexOf("export function wrapWithAccountName"));
  assert.match(wrap, /tenantWhere = " WHERE " \+ anySql/);
  assert.match(wrap, /tenantWhere = " WHERE FALSE"/);
  assert.match(wrap, /joinSql \+ tenantWhere/);
  assert.match(wrap, /if \(!join \|\| !map\.nteCustomerId\)/);
  assert.match(wrap, /contactBoundTenantSql/);
  assert.doesNotMatch(wrap, /if \(!join \|\| !map\.nteCustomerId\) return innerSql/);
  assert.doesNotMatch(wrap, /masterNoTenant/);
});

test("non-master GET of another tenant's contact is 404, identical to a missing id", async function () {
  const missing = await getRoute(MISSING_ID);
  const other = await getRoute(YB_CONTACT_ID);
  const missingBody = await missing.json();
  const otherBody = await other.json();
  assert.equal(missing.status, 404);
  assert.equal(other.status, 404);
  assert.deepEqual(otherBody, missingBody);
  assert.deepEqual(otherBody, { error: "Contact not found" });
  assert.equal("source" in otherBody, false);
  assert.ok(contactSqlHasTenantWhere());
});

test("non-master PATCH {title} of another tenant's contact is 404 and writes no override", async function () {
  const missing = await patchRoute(MISSING_ID, { title: "Hacked" });
  overrideInserts.length = 0;
  updateAttempts.length = 0;
  crmCalls.length = 0;
  const other = await patchRoute(YB_CONTACT_ID, { title: "Hacked" });
  const missingBody = await missing.json();
  const otherBody = await other.json();
  assert.equal(missing.status, 404);
  assert.equal(other.status, 404);
  assert.deepEqual(otherBody, missingBody);
  assert.equal(otherBody.error, "Contact not found");
  assert.deepEqual(otherBody.source, { env: "CRM_DATABASE_URL", contactTables: [] });
  noContactWrites();
  ybUnchanged();
});

test("non-master hygiene PATCH of another tenant's contact is 404 and does not UPDATE that row", async function () {
  const missing = await patchRoute(MISSING_ID, { contactType: "Other", isPrimaryEmail: false, dontSendMassMail: true });
  updateAttempts.length = 0;
  crmCalls.length = 0;
  overrideInserts.length = 0;
  const other = await patchRoute(YB_CONTACT_ID, {
    contactType: "Other",
    isPrimaryEmail: false,
    dontSendMassMail: true,
  });
  const missingBody = await missing.json();
  const otherBody = await other.json();
  assert.equal(missing.status, 404);
  assert.equal(other.status, 404);
  assert.deepEqual(otherBody, missingBody);
  assert.equal(otherBody.error, "Contact not found");
  assert.deepEqual(otherBody.source, { env: "CRM_DATABASE_URL", contactTables: [] });
  noContactWrites();
  ybUnchanged();
});

test("master with mg selected GET of a yb contact is 404, identical to a missing id", async function () {
  masterMgGate();
  const missing = await getRoute(MISSING_ID);
  const other = await getRoute(YB_CONTACT_ID);
  const missingBody = await missing.json();
  const otherBody = await other.json();
  assert.equal(missing.status, 404);
  assert.equal(other.status, 404);
  assert.deepEqual(otherBody, missingBody);
  assert.deepEqual(otherBody, { error: "Contact not found" });
});

test("master with mg selected PATCH of a yb contact is 404 and does not write", async function () {
  masterMgGate();
  const missingTitle = await patchRoute(MISSING_ID, { title: "Hacked" });
  overrideInserts.length = 0;
  updateAttempts.length = 0;
  crmCalls.length = 0;
  const otherTitle = await patchRoute(YB_CONTACT_ID, { title: "Hacked" });
  assert.equal(otherTitle.status, 404);
  assert.deepEqual(await otherTitle.json(), await missingTitle.json());
  noContactWrites();

  const missingHygiene = await patchRoute(MISSING_ID, { contactType: "Other" });
  updateAttempts.length = 0;
  crmCalls.length = 0;
  overrideInserts.length = 0;
  const otherHygiene = await patchRoute(YB_CONTACT_ID, { contactType: "Other" });
  assert.equal(otherHygiene.status, 404);
  assert.deepEqual(await otherHygiene.json(), await missingHygiene.json());
  noContactWrites();
  ybUnchanged();
});

test("same-tenant GET and PATCH still work", async function () {
  const getRes = await getRoute(MG_CONTACT_ID);
  const getBody = await getRes.json();
  assert.equal(getRes.status, 200);
  assert.equal(getBody.contact.id, MG_CONTACT_ID);
  assert.equal(getBody.contact.name, "MG Person");

  const titleRes = await patchRoute(MG_CONTACT_ID, { title: "Controller" });
  const titleBody = await titleRes.json();
  assert.equal(titleRes.status, 200);
  assert.equal(titleBody.contact.id, MG_CONTACT_ID);
  assert.ok(overrideInserts.length >= 1);
  assert.equal(overrideInserts[0].tenantId, MG_TENANT_ID);
  assert.equal(overrideInserts[0].contactId, MG_CONTACT_ID);

  const hygieneRes = await patchRoute(MG_CONTACT_ID, { contactType: "Remit" });
  const hygieneBody = await hygieneRes.json();
  assert.equal(hygieneRes.status, 200);
  assert.equal(hygieneBody.contact.contactType, "Remit");
  assert.equal(contactsStore[MG_CONTACT_ID].contact_type, "Remit");
  ybUnchanged();
});

test("loadCrmContact returns null for out-of-tenant and missing ids", async function () {
  const missing = await loadCrmContact(MISSING_ID, mgOpts());
  const other = await loadCrmContact(YB_CONTACT_ID, mgOpts());
  const same = await loadCrmContact(MG_CONTACT_ID, mgOpts());
  assert.equal(missing, null);
  assert.equal(other, null);
  assert.equal(same && same.contact.id, MG_CONTACT_ID);
  assert.ok(contactSqlHasTenantWhere());
});

test("updateCrmContact 404s before override for out-of-tenant ids", async function () {
  let caught: unknown = null;
  try {
    await updateCrmContact(YB_CONTACT_ID, { profile: { title: "Hacked" } }, mgOpts());
  } catch (e) {
    caught = e;
  }
  assert.ok(caught instanceof ContactHygieneWriteError);
  assert.equal((caught as ContactHygieneWriteError).message, "Contact not found");
  assert.equal((caught as ContactHygieneWriteError).status, 404);
  noContactWrites();
  ybUnchanged();
});

test("updateCrmContactHygiene 404s and does not UPDATE another tenant's row", async function () {
  let caught: unknown = null;
  try {
    await updateCrmContactHygiene(
      YB_CONTACT_ID,
      { contactType: "Other", isPrimaryEmail: false, dontSendMassMail: true },
      mgOpts()
    );
  } catch (e) {
    caught = e;
  }
  assert.ok(caught instanceof ContactHygieneWriteError);
  assert.equal((caught as ContactHygieneWriteError).message, "Contact not found");
  assert.equal((caught as ContactHygieneWriteError).status, 404);
  noContactWrites();
  ybUnchanged();
});

test("opportunityContactGuard inherits scoped loadCrmContact (out-of-tenant looks missing)", async function () {
  const missing = await assertOpportunityContactOnAccount({
    tenantId: MG_TENANT_ID,
    companyTag: MG_TAG,
    contactId: MISSING_ID,
    nteCustomerId: "mg-acct-1",
  });
  const other = await assertOpportunityContactOnAccount({
    tenantId: MG_TENANT_ID,
    companyTag: MG_TAG,
    contactId: YB_CONTACT_ID,
    nteCustomerId: "mg-acct-1",
  });
  const same = await assertOpportunityContactOnAccount({
    tenantId: MG_TENANT_ID,
    companyTag: MG_TAG,
    contactId: MG_CONTACT_ID,
    nteCustomerId: "mg-acct-1",
  });
  assert.deepEqual(other, missing);
  assert.deepEqual(other, { error: OPPORTUNITY_CONTACT_MISSING_ERROR, status: 400 });
  assert.equal(same, null);
});

test("uuid-style tenant_id fixture is 404 out of tenant and 200 in tenant", async function () {
  const missing = await getRoute(MISSING_ID);
  const other = await getRoute(YB_UUID_CONTACT_ID);
  const missingBody = await missing.json();
  const otherBody = await other.json();
  assert.equal(missing.status, 404);
  assert.equal(other.status, 404);
  assert.deepEqual(otherBody, missingBody);
  assert.deepEqual(otherBody, { error: "Contact not found" });

  gate.tenantId = CRM_YB_TENANT_ID;
  gate.companyTag = CRM_YB_COMPANY_TAG;
  const ok = await getRoute(YB_UUID_CONTACT_ID);
  const okBody = await ok.json();
  assert.equal(ok.status, 200);
  assert.equal(okBody.contact.id, YB_UUID_CONTACT_ID);
  assert.equal(okBody.contact.name, "YB UUID Person");
});

test("composite-id GET/PATCH of another tenant's contact is 404, identical to a missing composite id", async function () {
  const ybId = ybCompositeId();
  const missingId = missingCompositeId();
  const missing = await getRoute(missingId);
  const other = await getRoute(ybId);
  const missingBody = await missing.json();
  const otherBody = await other.json();
  assert.equal(missing.status, 404);
  assert.equal(other.status, 404);
  assert.deepEqual(otherBody, missingBody);
  assert.deepEqual(otherBody, { error: "Contact not found" });

  overrideInserts.length = 0;
  updateAttempts.length = 0;
  crmCalls.length = 0;
  const missingTitle = await patchRoute(missingId, { title: "Hacked" });
  overrideInserts.length = 0;
  updateAttempts.length = 0;
  crmCalls.length = 0;
  const otherTitle = await patchRoute(ybId, { title: "Hacked" });
  assert.equal(otherTitle.status, 404);
  assert.deepEqual(await otherTitle.json(), await missingTitle.json());
  noContactWrites();

  const missingHygiene = await patchRoute(missingId, { contactType: "Other" });
  updateAttempts.length = 0;
  crmCalls.length = 0;
  overrideInserts.length = 0;
  const otherHygiene = await patchRoute(ybId, { contactType: "Other" });
  assert.equal(otherHygiene.status, 404);
  assert.deepEqual(await otherHygiene.json(), await missingHygiene.json());
  noContactWrites();
  ybUnchanged();

  const loaded = await loadCrmContact(ybId, mgOpts());
  assert.equal(loaded, null);
  const same = await getRoute(mgCompositeId());
  assert.equal(same.status, 200);
  assert.equal((await same.json()).contact.id, MG_CONTACT_ID);
});

test("stampTodaySalespersonLabels does not enrich an out-of-tenant contact", async function () {
  function item(contactId: string, contactName: string) {
    return {
      id: "act-" + contactId,
      tenantId: MG_TENANT_ID,
      accountCustNum: "",
      accountId: "",
      nteCustomerId: "",
      account_id: "",
      opportunityId: "",
      type: "call" as const,
      body: "follow up",
      followUpAt: "2026-11-19T12:00:00.000Z",
      follow_up_at: "2026-11-19T12:00:00.000Z",
      date: "2026-11-19",
      createdBy: "user-mg",
      createdAt: "2026-11-19T12:00:00.000Z",
      href: "/crm/today",
      kind: "call" as const,
      label: "Call",
      due: "today" as const,
      contactId: contactId,
      contactName: contactName,
    };
  }
  const labeled = await stampTodaySalespersonLabels({
    tenantId: MG_TENANT_ID,
    companyTag: MG_TAG,
    items: [item(YB_CONTACT_ID, ""), item(MG_CONTACT_ID, "")],
    scope: { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001"] },
  });
  assert.equal(labeled.length, 2);
  assert.notEqual(labeled[0].contactName, "YB Person");
  assert.equal(labeled[0].contactName || "", "");
  assert.equal(labeled[1].contactName, "MG Person");
});
