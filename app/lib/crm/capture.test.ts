import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nteTenantMatchers } from "./accountsModel";
import {
  CRM_CAPTURE_API,
  CRM_CAPTURE_HREF,
  CRM_CAPTURE_TABLE,
  CRM_MAILBOX_TABLE,
  captureItemKey,
  captureStatusCopy,
  captureTimelineEmptyCopy,
  crmCaptureProviderLabel,
  crmCaptureSourceLabel,
  formatCapturedActivityBody,
  isCapturedActivity,
  matchCaptureTargets,
  normalizeCaptureEmail,
  parseCrmCaptureProvider,
  parseCrmCaptureSource,
  requireCrmCaptureProvider,
  requireCrmCaptureSource,
  uniqueCaptureEmails,
} from "./captureModel";
import { captureRedirectUri, configuredCaptureProviders, openSecret, readCaptureState, sealSecret, signCaptureState } from "./captureOAuth";
import { parseCaptureIngestBody } from "./captureProviders";

const here = dirname(fileURLToPath(import.meta.url));

function read(rel: string) {
  return readFileSync(join(here, rel), "utf8");
}

test("capture providers and sources parse", function () {
  assert.equal(parseCrmCaptureProvider("Outlook"), "microsoft");
  assert.equal(parseCrmCaptureProvider("gmail"), "google");
  assert.equal(requireCrmCaptureProvider("microsoft"), "microsoft");
  assert.throws(function () {
    requireCrmCaptureProvider("slack");
  }, /microsoft or google/);
  assert.equal(parseCrmCaptureSource("event"), "meeting");
  assert.equal(requireCrmCaptureSource("mail"), "email");
  assert.equal(crmCaptureProviderLabel("microsoft"), "Outlook");
  assert.equal(crmCaptureSourceLabel("meeting"), "Meeting");
  assert.equal(normalizeCaptureEmail("  Pat@Acme.TEST "), "pat@acme.test");
  assert.deepEqual(uniqueCaptureEmails(["a@x.com", "A@x.com", "nope", ""]), ["a@x.com"]);
  assert.equal(captureItemKey({ provider: "microsoft", externalId: "aa" }), "microsoft:aa");
});

test("matchCaptureTargets links contact email to account and newest open opp", function () {
  const contacts = [{ id: "c1", email: "buyer@acme.test", nteCustomerId: "A-1" }];
  const accounts = [
    { nteCustomerId: "A-1", email: "ap@acme.test", informCustomerId: "1001", accountNumber: "1001", name: "Acme" },
    { nteCustomerId: "B-2", email: "other@beta.test", informCustomerId: "2002", accountNumber: "2002", name: "Beta" },
  ];
  const opportunities = [
    { id: "old", nteCustomerId: "A-1", name: "Renewal", stage: "Lead", updatedAt: "2026-01-01T00:00:00.000Z" },
    { id: "new", nteCustomerId: "A-1", name: "Q3 pricing", stage: "Quote", updatedAt: "2026-09-18T00:00:00.000Z" },
    { id: "won", nteCustomerId: "A-1", name: "Old deal", stage: "Won", updatedAt: "2026-09-19T00:00:00.000Z" },
    { id: "other", nteCustomerId: "B-2", name: "Q3 pricing", stage: "Lead", updatedAt: "2026-09-20T00:00:00.000Z" },
  ];
  const byContact = matchCaptureTargets({ emails: ["buyer@acme.test"], subject: "hello" }, contacts, accounts, opportunities);
  assert.ok(byContact);
  assert.equal(byContact && byContact.accountCustNum, "A-1");
  assert.equal(byContact && byContact.contactId, "c1");
  assert.equal(byContact && byContact.opportunityId, "new");

  const bySubject = matchCaptureTargets({ emails: ["buyer@acme.test"], subject: "Re: Renewal kickoff" }, contacts, accounts, opportunities);
  assert.equal(bySubject && bySubject.opportunityId, "old");

  const byAccountEmail = matchCaptureTargets({ emails: ["ap@acme.test"], subject: "" }, [], accounts, opportunities);
  assert.equal(byAccountEmail && byAccountEmail.accountCustNum, "A-1");

  assert.equal(matchCaptureTargets({ emails: ["nobody@x.test"], subject: "" }, contacts, accounts, opportunities), null);
});

test("captured body and empty-state copy", function () {
  const body = formatCapturedActivityBody({
    source: "email",
    provider: "microsoft",
    externalId: "m1",
    threadId: "t1",
    subject: "Quote",
    body: "Can you send pricing?",
    occurredAt: "2026-09-18T15:00:00.000Z",
    emails: ["buyer@acme.test"],
    createdBy: "mike@yb.test",
  });
  assert.match(body, /Participants: buyer@acme.test/);
  assert.match(body, /Subject: Quote/);
  assert.match(body, /Can you send pricing/);
  const disconnected = captureStatusCopy({ configured: true, connected: false, providers: ["microsoft"] });
  assert.match(disconnected.title, /Connect mailbox/);
  const missing = captureStatusCopy({ configured: false, connected: false, providers: [] });
  assert.match(missing.title, /not configured/);
  assert.match(captureTimelineEmptyCopy(false).body, /Connect Outlook or Google/);
  assert.equal(isCapturedActivity({ source: "email" }), true);
  assert.equal(isCapturedActivity({ type: "meeting" }), true);
  assert.equal(isCapturedActivity({ type: "note", source: "" }), false);
});

test("OAuth state and token seal round-trip", function () {
  const signed = signCaptureState({
    tenantId: "t1",
    userId: "u1",
    provider: "microsoft",
    nonce: "abc",
    exp: Date.now() + 60_000,
  });
  const read = readCaptureState(signed);
  assert.equal(read.tenantId, "t1");
  assert.equal(read.userId, "u1");
  assert.equal(read.provider, "microsoft");
  const sealed = sealSecret("refresh-token");
  assert.notEqual(sealed, "refresh-token");
  assert.equal(openSecret(sealed), "refresh-token");
  assert.equal(openSecret("plain-legacy"), "plain-legacy");
  assert.deepEqual(configuredCaptureProviders(), []);
  assert.equal(captureRedirectUri().indexOf("/api/crm/integrations/callback") >= 0, true);
});

test("ingest body parser normalizes items", function () {
  const items = parseCaptureIngestBody({
    items: [
      {
        source: "meeting",
        provider: "google",
        id: "evt-1",
        subject: "Kickoff",
        attendees: ["buyer@acme.test", "me@yb.test"],
        start: "2026-09-20T14:00:00.000Z",
      },
    ],
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].source, "meeting");
  assert.equal(items[0].provider, "google");
  assert.equal(items[0].externalId, "evt-1");
  assert.deepEqual(items[0].emails, ["buyer@acme.test", "me@yb.test"]);
});

const LOOKUP_TENANT_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const LOOKUP_EMAIL = "buyer@acme.test";

type SqlCall = { text: string; params: unknown[] };
const lookupSqlCalls: SqlCall[] = [];
let getCrmSqlCount = 0;
let mockContactColumns = true;
let mockCustomerTenantColumn = true;

function lookupSchemaRows(): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [
    { table_name: "nte_contacts", column_name: "id" },
    { table_name: "nte_contacts", column_name: "email" },
    { table_name: "nte_contacts", column_name: "nte_customer_id" },
    { table_name: "nte_customer", column_name: "id" },
    { table_name: "nte_customer", column_name: "cust_num" },
    { table_name: "nte_customer", column_name: "account_number" },
  ];
  if (mockContactColumns) rows.push({ table_name: "nte_contacts", column_name: "tenant_id" });
  if (mockCustomerTenantColumn) rows.push({ table_name: "nte_customer", column_name: "tenant_id" });
  return rows;
}

function createLookupMockSql() {
  async function query(text: string, params: unknown[] = []) {
    lookupSqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) return lookupSchemaRows();
    return [];
  }
  const sql = function (text: string, params?: unknown[]) {
    return query(text, params || []);
  };
  (sql as { query: typeof query }).query = query;
  return sql;
}

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getCrmSql: function () {
      getCrmSqlCount += 1;
      return createLookupMockSql();
    },
  },
});

function resetLookupSql() {
  lookupSqlCalls.length = 0;
  getCrmSqlCount = 0;
  mockContactColumns = true;
  mockCustomerTenantColumn = true;
}

function lookupSelectCall(): SqlCall | undefined {
  for (let i = 0; i < lookupSqlCalls.length; i++) {
    const call = lookupSqlCalls[i];
    if (/FROM public\.nte_contacts/i.test(call.text) && !/information_schema/i.test(call.text)) return call;
  }
  return undefined;
}

async function loadLookup() {
  return import("./capture");
}

test("lookupContactsByEmails mock SQL binds ANY(tenantTags) and throws before SQL when empty", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  const tenantTags = nteTenantMatchers(LOOKUP_TENANT_ID);

  resetLookupSql();
  await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
  assert.ok(getCrmSqlCount >= 1, "scoped lookup may open CRM SQL");
  const select = lookupSelectCall();
  assert.ok(select, "scoped lookup must issue a contacts SELECT");
  assert.match(select.text, /TRIM\(c\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  assert.match(select.text, /LEFT JOIN public\.nte_customer cust/);
  assert.match(select.text, /TRIM\(cust\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  const boundTags = select.params.filter(function (value) {
    return Array.isArray(value);
  });
  assert.deepEqual(boundTags, [tenantTags]);
  assert.equal(select.params.indexOf(LOOKUP_EMAIL) >= 0, true);

  resetLookupSql();
  await assert.rejects(function () {
    return lookupContactsByEmails([LOOKUP_EMAIL], "");
  }, /Select a tenant/);
  assert.equal(getCrmSqlCount, 0);
  assert.deepEqual(lookupSqlCalls, []);

  resetLookupSql();
  await assert.rejects(function () {
    return lookupContactsByEmails([LOOKUP_EMAIL], "   ");
  }, /Select a tenant/);
  assert.equal(getCrmSqlCount, 0);
  assert.deepEqual(lookupSqlCalls, []);

  resetLookupSql();
  await assert.rejects(function () {
    return lookupContactsByEmails([LOOKUP_EMAIL], "not-a-uuid");
  }, /Select a tenant/);
  assert.equal(getCrmSqlCount, 0);
  assert.deepEqual(lookupSqlCalls, []);
});

test("lookupContactsByEmails respects rep book scope and does not widen", async function () {
  const { lookupContactsByEmails } = await loadLookup();

  resetLookupSql();
  const emptyBook = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID, {
    role: "salesperson",
    salesmanKeys: ["H"],
    customerNums: [],
  });
  assert.deepEqual(emptyBook, []);
  assert.equal(getCrmSqlCount, 0);
  assert.deepEqual(lookupSqlCalls, []);

  resetLookupSql();
  await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID, {
    role: "salesperson",
    salesmanKeys: ["H"],
    customerNums: ["1001"],
  });
  const select = lookupSelectCall();
  assert.ok(select);
  assert.match(select.text, /TRIM\(c\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  assert.match(select.text, /TRIM\(cust\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  assert.match(select.text, /LOWER\(TRIM\(COALESCE\(cust\.cust_num::text, ''\)\)\) IN /);
  assert.match(select.text, /string_to_array\(\$\d+::text, chr\(31\)\)/);
  assert.equal(select.params.indexOf("1001") >= 0, true);
});

test("lookupContactsByEmails warns and fail-closes when the tenant column is missing", async function () {
  const { lookupContactsByEmails, resetCaptureLookupWarningsForTests } = await loadLookup();
  resetCaptureLookupWarningsForTests();
  const warnings: string[] = [];
  const origWarn = console.warn;
  console.warn = function (message?: unknown) {
    warnings.push(String(message == null ? "" : message));
  };
  try {
    resetLookupSql();
    mockContactColumns = false;
    const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
    assert.deepEqual(rows, []);
    assert.equal(lookupSelectCall(), undefined);
    assert.ok(lookupSqlCalls.some(function (call) {
      return /information_schema\.columns/i.test(call.text);
    }));
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /\[crm-capture\] contacts tenant column missing; contact email lookup fail-closed/);
    assert.doesNotMatch(warnings[0], /@|token|secret|password|bearer/i);
    assert.doesNotMatch(warnings[0], /aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/);
    assert.doesNotMatch(warnings[0], /buyer@acme\.test/);

    resetLookupSql();
    mockContactColumns = false;
    const again = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
    assert.deepEqual(again, []);
    assert.equal(warnings.length, 1, "contacts tenant-column warning is once per process");
  } finally {
    console.warn = origWarn;
    resetCaptureLookupWarningsForTests();
  }
});

test("lookupContactsByEmails warns once when the customer tenant column is missing", async function () {
  const { lookupContactsByEmails, resetCaptureLookupWarningsForTests } = await loadLookup();
  resetCaptureLookupWarningsForTests();
  const warnings: string[] = [];
  const origWarn = console.warn;
  console.warn = function (message?: unknown) {
    warnings.push(String(message == null ? "" : message));
  };
  try {
    resetLookupSql();
    mockCustomerTenantColumn = false;
    await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
    const first = lookupSelectCall();
    assert.ok(first, "contacts SELECT still runs without a customer join");
    assert.doesNotMatch(first.text, /LEFT JOIN public\.nte_customer/);
    assert.match(first.text, /TRIM\(c\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
    assert.match(first.text, /NULL AS nte_customer_id/);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /\[crm-capture\] customer tenant column missing; contact account join fail-closed/);
    assert.doesNotMatch(warnings[0], /@|token|secret|password|bearer/i);
    assert.doesNotMatch(warnings[0], /aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/);
    assert.doesNotMatch(warnings[0], /buyer@acme\.test/);

    resetLookupSql();
    mockCustomerTenantColumn = false;
    await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
    assert.equal(warnings.length, 1, "customer tenant-column warning is once per process");
  } finally {
    console.warn = origWarn;
    resetCaptureLookupWarningsForTests();
  }
});

test("ingestCapturedItems looks up contacts with tenant tags and book scope", async function () {
  const { ingestCapturedItems } = await loadLookup();
  resetLookupSql();
  await ingestCapturedItems({
    tenantId: LOOKUP_TENANT_ID,
    items: [
      {
        source: "email",
        provider: "microsoft",
        externalId: "msg-1",
        emails: [LOOKUP_EMAIL],
        subject: "Quote",
        body: "Pricing?",
      },
    ],
    scope: { role: "salesperson", salesmanKeys: ["H"], customerNums: ["1001"] },
  }).catch(function () {
    return { inserted: 0, linked: 0, skipped: 0 };
  });
  const select = lookupSelectCall();
  assert.ok(select, "ingest must look up contacts");
  assert.match(select.text, /TRIM\(c\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  assert.match(select.text, /TRIM\(cust\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  assert.match(select.text, /string_to_array\(\$\d+::text, chr\(31\)\)/);
  const boundTags = select.params.filter(function (value) {
    return Array.isArray(value);
  });
  assert.deepEqual(boundTags, [nteTenantMatchers(LOOKUP_TENANT_ID)]);
  assert.equal(select.params.indexOf("1001") >= 0, true);
  assert.equal(select.params.indexOf(LOOKUP_EMAIL) >= 0, true);
});

test("captured activity links only the activity tenant's contact for a shared email", function () {
  const email = "shared.buyer@acme.test";
  const tenantAContacts = [{ id: "contact-a", email: email, nteCustomerId: "acct-a" }];
  const tenantBContacts = [{ id: "contact-b", email: email, nteCustomerId: "acct-b" }];
  const tenantAAccounts = [
    { nteCustomerId: "acct-a", email: "ap-a@acme.test", informCustomerId: "1001", accountNumber: "1001", name: "Acme A" },
  ];
  const tenantBAccounts = [
    { nteCustomerId: "acct-b", email: "ap-b@acme.test", informCustomerId: "2002", accountNumber: "2002", name: "Acme B" },
  ];
  const item = { emails: [email], subject: "Quote follow-up" };

  const bothTenantsUnscoped = tenantAContacts.concat(tenantBContacts);
  const leaked = matchCaptureTargets(item, bothTenantsUnscoped, tenantAAccounts.concat(tenantBAccounts), []);
  assert.ok(leaked, "unscoped lookup would still produce a link");

  const inA = matchCaptureTargets(item, tenantAContacts, tenantAAccounts, []);
  assert.ok(inA);
  assert.equal(inA && inA.contactId, "contact-a");
  assert.equal(inA && inA.accountCustNum, "acct-a");
  assert.notEqual(inA && inA.contactId, "contact-b");
  assert.notEqual(inA && inA.accountCustNum, "acct-b");

  const onlyInB = matchCaptureTargets(item, [], tenantAAccounts, []);
  assert.equal(onlyInB, null);

  const emptyTenant = matchCaptureTargets(item, [], [], []);
  assert.equal(emptyTenant, null);
});

test("capture stays on crm_activities + mailbox connections and off owned lanes", function () {
  assert.equal(CRM_CAPTURE_HREF, "/crm/integrations");
  assert.equal(CRM_CAPTURE_API, "/api/crm/integrations");
  assert.equal(CRM_CAPTURE_TABLE, "public.crm_activities");
  assert.equal(CRM_MAILBOX_TABLE, "public.crm_mailbox_connections");
  const schema = read("schema.sql");
  assert.match(schema, /ADD COLUMN IF NOT EXISTS source/);
  assert.match(schema, /ADD COLUMN IF NOT EXISTS external_id/);
  assert.match(schema, /crm_mailbox_connections/);
  assert.match(schema, /crm_activities_external_uidx/);
  assert.doesNotMatch(schema, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(schema, /commission_pct|pay_split|spif/i);
  const panel = read("../../components/crm/CrmFollowUpPanel.tsx");
  assert.match(panel, /CrmCaptureBanner/);
  assert.doesNotMatch(panel, /from ["'].*\/capture["']/);
  const today = read("../../crm/today/CrmTodayClient.tsx");
  assert.doesNotMatch(today, /CrmCaptureBanner|integrations/);
  const quotes = read("../../crm/quotes/page.tsx");
  assert.doesNotMatch(quotes, /integrations|mailbox/);
  const cashFlow = read("../glCashFlow.ts");
  assert.doesNotMatch(cashFlow, /crm_mailbox_connections|CRM_CAPTURE/);
});
