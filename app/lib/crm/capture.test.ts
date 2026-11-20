import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TenantAuthError } from "../auth/tenantAuthError";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";
import { nteTenantMatchers } from "./accountsModel";
import {
  captureQueryErrorCode,
  CRM_CAPTURE_API,
  CRM_CAPTURE_CONNECT_PUBLIC_ERROR,
  CRM_CAPTURE_HREF,
  CRM_CAPTURE_TABLE,
  CRM_MAILBOX_TABLE,
  CRM_SYNC_PUBLIC_ERROR,
  publicCaptureQueryError,
  publicMailboxLastError,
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

test("mailbox lastError is curated copy, never driver SQL", function () {
  const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
  assert.equal(publicMailboxLastError(SENTINEL), CRM_SYNC_PUBLIC_ERROR);
  assert.equal(publicMailboxLastError("permission denied for table crm_mailbox_connections"), CRM_SYNC_PUBLIC_ERROR);
  assert.equal(publicMailboxLastError(""), "");
  assert.equal(publicMailboxLastError(null), "");
  const sync = read("../../api/crm/integrations/sync/route.ts");
  assert.match(sync, /CRM_SYNC_PUBLIC_ERROR/);
  assert.doesNotMatch(sync, /crmErrorText/);
  const capture = read("./capture.ts");
  assert.match(capture, /publicMailboxLastError/);
});

test("integrations ?error is a known code, never provider or SQL text", function () {
  const SENTINEL = 'invalid_client relation "zz_sentinel_c" does not exist';
  assert.equal(captureQueryErrorCode("not-configured"), "not-configured");
  assert.equal(captureQueryErrorCode("access_denied"), "access_denied");
  assert.equal(captureQueryErrorCode(SENTINEL), "connect-failed");
  assert.equal(publicCaptureQueryError("not-configured"), "Mailbox capture is not configured.");
  assert.equal(publicCaptureQueryError("access_denied"), "Mailbox connect was cancelled or denied.");
  assert.equal(publicCaptureQueryError(SENTINEL), CRM_CAPTURE_CONNECT_PUBLIC_ERROR);
  assert.equal(String(publicCaptureQueryError(SENTINEL)).indexOf("invalid_client") < 0, true);
  assert.equal(String(publicCaptureQueryError(SENTINEL)).indexOf("zz_sentinel") < 0, true);

  const page = read("../../crm/integrations/page.tsx");
  assert.match(page, /publicCaptureQueryError/);
  assert.doesNotMatch(page, /error = Array\.isArray\(errorParam\) \? errorParam\[0\] : errorParam/);
  const callback = read("../../api/crm/integrations/callback/route.ts");
  assert.match(callback, /captureQueryErrorCode/);
  assert.match(callback, /\?error=connect-failed/);
  assert.doesNotMatch(callback, /crmErrorText/);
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

function lookupContactsByEmailsSource(src: string): string {
  const start = src.indexOf("async function lookupContactsByEmails");
  const end = src.indexOf("\nexport async function loadCaptureDirectory", start);
  assert.ok(start >= 0 && end > start, "lookupContactsByEmails must sit above loadCaptureDirectory");
  return src.slice(start, end);
}

function ingestLookupCallSite(src: string): string {
  const start = src.indexOf("export async function ingestCapturedItems");
  const end = src.indexOf("\nexport async function tenantHasCapture", start);
  assert.ok(start >= 0 && end > start, "ingestCapturedItems must sit above tenantHasCapture");
  return src.slice(start, end);
}

const LOOKUP_TENANT_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTHER_TENANT_ID = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const LOOKUP_EMAIL = "buyer@acme.test";

type SqlCall = { text: string; params: unknown[] };
type ContactFixture = { id: string; email: string; nte_customer_id: string; tenant_id?: string };
type CustomerFixture = { id: string; cust_num?: string; tenant_id?: string };
const lookupSqlCalls: SqlCall[] = [];
let getCrmSqlCount = 0;
let mockContactColumns = true;
let mockCustomerTenantColumn = true;
let contactFixtures: ContactFixture[] = [];
let customerFixtures: CustomerFixture[] = [];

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

function simulateLookup(text: string, params: unknown[]): Record<string, unknown>[] {
  const emails: string[] = [];
  let tenantTags: string[] = [];
  let bookNums: string[] = [];
  for (let i = 0; i < params.length; i++) {
    if (Array.isArray(params[i])) {
      tenantTags = (params[i] as unknown[]).map(function (tag) {
        return String(tag).trim().toLowerCase();
      });
      continue;
    }
    const value = String(params[i] == null ? "" : params[i]).trim().toLowerCase();
    if (value.indexOf("@") >= 0) emails.push(value);
  }
  const hasJoin = /LEFT JOIN(?:\s+LATERAL)?[\s\S]*public\.nte_customer/i.test(text);
  const hasLateral = /LEFT JOIN LATERAL/i.test(text);
  const hasCustNumOr = /TRIM\(cust\.cust_num::text\)/i.test(text);
  const hasBook = /string_to_array/i.test(text);
  const lateralStart = text.search(/LEFT JOIN LATERAL/i);
  const lateralEnd = lateralStart >= 0 ? text.indexOf(") cust ON", lateralStart) : -1;
  const lateralSql = lateralStart >= 0 && lateralEnd > lateralStart ? text.slice(lateralStart, lateralEnd) : "";
  const bookAfterPick = hasLateral && hasBook && lateralSql && !/string_to_array/i.test(lateralSql);
  const onePerContact = hasLateral
    ? /LIMIT\s+1/i.test(lateralSql)
    : /DISTINCT ON\s*\(\s*c\.id\s*\)/i.test(text);
  const preferIdMatch = /CASE WHEN\s+TRIM\(cust\.id::text\)\s*=/i.test(text);
  const idTiebreak = /CASE WHEN[\s\S]+THEN 0 ELSE 1 END,\s*cust\.id/i.test(text);
  const projectCustId = /cust\.id::text AS nte_customer_id/i.test(text);
  if (hasBook) {
    for (let i = params.length - 1; i >= 0; i--) {
      if (Array.isArray(params[i])) continue;
      const raw = String(params[i] == null ? "" : params[i]);
      if (raw.indexOf("@") >= 0) continue;
      bookNums = raw.split("\u001f").map(function (part) {
        return String(part || "").trim().toLowerCase();
      }).filter(Boolean);
      break;
    }
  }
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < contactFixtures.length; i++) {
    const contact = contactFixtures[i];
    const email = String(contact.email || "").trim().toLowerCase();
    if (emails.indexOf(email) < 0) continue;
    const contactTenant = String(contact.tenant_id || LOOKUP_TENANT_ID).trim().toLowerCase();
    if (tenantTags.length && tenantTags.indexOf(contactTenant) < 0) continue;
    const key = String(contact.nte_customer_id || "").trim();
    const candidates: { cust: CustomerFixture; idHit: boolean }[] = [];
    if (hasJoin) {
      for (let j = 0; j < customerFixtures.length; j++) {
        const cust = customerFixtures[j];
        const custTenant = String(cust.tenant_id || "").trim().toLowerCase();
        if (tenantTags.length && tenantTags.indexOf(custTenant) < 0) continue;
        const idHit = String(cust.id || "").trim() === key;
        const numHit = hasCustNumOr && String(cust.cust_num || "").trim() === key;
        if (!(idHit || numHit)) continue;
        if (hasBook && !bookAfterPick) {
          const num = String(cust.cust_num || "").trim().toLowerCase();
          if (bookNums.indexOf(num) < 0) continue;
        }
        candidates.push({ cust: cust, idHit: idHit });
      }
    }
    function inBook(cust: CustomerFixture): boolean {
      if (!hasBook) return true;
      const num = String(cust.cust_num || "").trim().toLowerCase();
      return bookNums.indexOf(num) >= 0;
    }
    if (hasBook && !candidates.length) continue;
    function linkFor(cust: CustomerFixture): string {
      return projectCustId ? String(cust.id || "") : contact.nte_customer_id;
    }
    if (hasJoin && candidates.length) {
      if (onePerContact) {
        candidates.sort(function (a, b) {
          if (preferIdMatch && Number(b.idHit) !== Number(a.idHit)) {
            return Number(b.idHit) - Number(a.idHit);
          }
          if (idTiebreak) {
            return String(a.cust.id || "").localeCompare(String(b.cust.id || ""));
          }
          return 0;
        });
        const picked = candidates[0];
        if (bookAfterPick && !inBook(picked.cust)) continue;
        out.push({
          id: contact.id,
          email: contact.email,
          nte_customer_id: linkFor(picked.cust),
        });
      } else {
        for (let k = 0; k < candidates.length; k++) {
          out.push({
            id: contact.id,
            email: contact.email,
            nte_customer_id: linkFor(candidates[k].cust),
          });
        }
      }
    } else {
      out.push({
        id: contact.id,
        email: contact.email,
        nte_customer_id: null,
      });
    }
  }
  return out;
}

function createLookupMockSql() {
  async function query(text: string, params: unknown[] = []) {
    lookupSqlCalls.push({ text: text, params: params });
    if (/information_schema\.columns/i.test(text)) return lookupSchemaRows();
    if (/FROM public\.nte_contacts/i.test(text)) return simulateLookup(text, params);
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
  contactFixtures = [];
  customerFixtures = [];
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

test("lookupContactsByEmails binds the activity tenant and fail-closes when empty", function () {
  const src = read("capture.ts");
  const lookup = lookupContactsByEmailsSource(src);
  const ingest = ingestLookupCallSite(src);
  assert.match(lookup, /const tenantTags = requireCaptureTenantMatchers/);
  assert.match(lookup, /pickColumn\(contactCols, \["tenant_id", "tenant"\]\)/);
  assert.match(lookup, /TRIM\(c\.\$\{ident\(tenantCol\)\}::text\) = ANY\(\$\{tenantTagsPlaceholder\}::text\[\]\)/);
  assert.match(lookup, /TRIM\(cust\.\$\{ident\(custTenantCol\)\}::text\) = ANY\(\$\{tenantTagsPlaceholder\}::text\[\]\)/);
  assert.match(lookup, /console\.warn\("\[crm-capture\] contacts tenant column missing; contact email lookup fail-closed"\)/);
  assert.match(lookup, /cust\.\$\{ident\(custIdCol\)\}::text/);
  assert.match(lookup, /LEFT JOIN LATERAL/);
  assert.match(lookup, /ORDER BY CASE WHEN \$\{idEq\} THEN 0 ELSE 1 END, cust\.\$\{ident\(custIdCol\)\}/);
  assert.match(lookup, /LIMIT 1/);
  assert.match(lookup, /OR TRIM\(cust\." \+ ident\(custInformCol\) \+ "::text\) = " \+ contactKey/);
  assert.doesNotMatch(lookup, /DISTINCT ON \(c\.\$\{ident\(idCol\)\}\)/);
  assert.doesNotMatch(lookup, /ORDER BY c\.\$\{ident\(idCol\)\}, CASE WHEN \$\{idEq\} THEN 0 ELSE 1 END/);
  assert.doesNotMatch(lookup, /CASE WHEN cust\.\$\{ident\(custIdCol\)\} IS NOT NULL THEN c\.\$\{ident\(customerCol\)\}::text END/);
  assert.doesNotMatch(lookup, /customerCol \? "c\." \+ ident\(customerCol\) \+ "::text" : "NULL"/);
  assert.doesNotMatch(lookup, /crmTenantMatchers/);
  assert.doesNotMatch(lookup, /CRM_YB_/);
  assert.match(
    ingest,
    /lookupContactsByEmails\(\s*uniqueCaptureEmails\(emails\),\s*opts\.tenantId,\s*opts\.scope,\s*opts\.companyTag\s*\)/
  );
  assert.match(ingest, /requireCaptureTenantMatchers\(opts\.tenantId \|\| "", opts\.companyTag\)/);
  assert.match(ingest, /if \(captureBookIsEmpty\(opts\.scope\)\)/);
  assert.doesNotMatch(
    lookupContactsByEmailsSource(src),
    /WHERE LOWER\(TRIM\(\$\{ident\(emailCol\)\}::text\)\) IN \(\$\{placeholders\.join\(", "\)\}\)\s*\n\s*LIMIT 200/
  );
});

test("lookupContactsByEmails mock SQL binds ANY(tenantTags) and throws before SQL when empty", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  const tenantTags = nteTenantMatchers(LOOKUP_TENANT_ID);

  resetLookupSql();
  await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
  assert.ok(getCrmSqlCount >= 1, "scoped lookup may open CRM SQL");
  const select = lookupSelectCall();
  assert.ok(select, "scoped lookup must issue a contacts SELECT");
  assert.match(select.text, /TRIM\(c\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  assert.match(select.text, /LEFT JOIN LATERAL/);
  assert.match(select.text, /FROM public\.nte_customer cust/);
  assert.match(select.text, /cust\.id::text AS nte_customer_id/);
  assert.match(select.text, /OR TRIM\(cust\.cust_num::text\) = TRIM\(c\.nte_customer_id::text\)/);
  assert.match(select.text, /ORDER BY CASE WHEN TRIM\(cust\.id::text\) = TRIM\(c\.nte_customer_id::text\) THEN 0 ELSE 1 END,\s*cust\.id/);
  assert.match(select.text, /LIMIT 1/);
  assert.doesNotMatch(select.text, /DISTINCT ON \(c\.id\)/);
  assert.doesNotMatch(select.text, /CASE WHEN cust\.id IS NOT NULL THEN c\.nte_customer_id::text END/);
  assert.match(select.text, /TRIM\(cust\.tenant_id::text\) = ANY\(\$\d+::text\[\]\)/);
  const boundTags = select.params.filter(function (value) {
    return Array.isArray(value);
  });
  assert.deepEqual(boundTags, [tenantTags]);
  assert.equal(select.params.indexOf(LOOKUP_EMAIL) >= 0, true);

  function isPickOneTenant(e: unknown) {
    return e instanceof TenantAuthError && e.message === PICK_ONE_TENANT;
  }

  resetLookupSql();
  await assert.rejects(function () {
    return lookupContactsByEmails([LOOKUP_EMAIL], "");
  }, isPickOneTenant);
  assert.equal(getCrmSqlCount, 0);
  assert.deepEqual(lookupSqlCalls, []);

  resetLookupSql();
  await assert.rejects(function () {
    return lookupContactsByEmails([LOOKUP_EMAIL], "   ");
  }, isPickOneTenant);
  assert.equal(getCrmSqlCount, 0);
  assert.deepEqual(lookupSqlCalls, []);

  resetLookupSql();
  await assert.rejects(function () {
    return lookupContactsByEmails([LOOKUP_EMAIL], "not-a-uuid");
  }, isPickOneTenant);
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
  assert.match(select.text, /LEFT JOIN LATERAL/);
  assert.match(select.text, /LOWER\(TRIM\(COALESCE\(cust\.cust_num::text, ''\)\)\) IN /);
  assert.match(select.text, /string_to_array\(\$\d+::text, chr\(31\)\)/);
  assert.match(select.text, /cust\.id::text AS nte_customer_id/);
  const lateral = select.text.slice(select.text.search(/LEFT JOIN LATERAL/i), select.text.indexOf(") cust ON"));
  assert.doesNotMatch(lateral, /string_to_array/);
  assert.equal(select.params.indexOf("1001") >= 0, true);
});

test("lookupContactsByEmails gives no link when the customer join misses under see-all", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  resetLookupSql();
  contactFixtures = [{ id: "contact-1", email: LOOKUP_EMAIL, nte_customer_id: "acct-inform", tenant_id: LOOKUP_TENANT_ID }];
  const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
  assert.deepEqual(rows, [{ id: "contact-1", email: LOOKUP_EMAIL, nteCustomerId: "" }]);
  const select = lookupSelectCall();
  assert.ok(select);
  assert.match(select.text, /cust\.id::text AS nte_customer_id/);
  assert.doesNotMatch(select.text, /string_to_array/);
});

test("lookupContactsByEmails gives no link when the contact points at another tenant's customer", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  resetLookupSql();
  contactFixtures = [{ id: "contact-1", email: LOOKUP_EMAIL, nte_customer_id: "acct-b", tenant_id: LOOKUP_TENANT_ID }];
  customerFixtures = [{ id: "acct-b", cust_num: "2002", tenant_id: OTHER_TENANT_ID }];
  const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
  assert.deepEqual(rows, [{ id: "contact-1", email: LOOKUP_EMAIL, nteCustomerId: "" }]);
});

test("lookupContactsByEmails gives no link when the customer id does not exist", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  resetLookupSql();
  contactFixtures = [{ id: "contact-1", email: LOOKUP_EMAIL, nte_customer_id: "does-not-exist", tenant_id: LOOKUP_TENANT_ID }];
  customerFixtures = [{ id: "acct-a", cust_num: "1001", tenant_id: LOOKUP_TENANT_ID }];
  const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
  assert.deepEqual(rows, [{ id: "contact-1", email: LOOKUP_EMAIL, nteCustomerId: "" }]);
});

test("lookupContactsByEmails gives no link when the customer tenant column is missing", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  const warnings: string[] = [];
  const origWarn = console.warn;
  console.warn = function (message?: unknown) {
    warnings.push(String(message == null ? "" : message));
  };
  try {
    resetLookupSql();
    mockCustomerTenantColumn = false;
    contactFixtures = [{ id: "contact-1", email: LOOKUP_EMAIL, nte_customer_id: "acct-a", tenant_id: LOOKUP_TENANT_ID }];
    customerFixtures = [{ id: "acct-a", cust_num: "1001", tenant_id: LOOKUP_TENANT_ID }];
    const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
    assert.deepEqual(rows, [{ id: "contact-1", email: LOOKUP_EMAIL, nteCustomerId: "" }]);
    const select = lookupSelectCall();
    assert.ok(select);
    assert.match(select.text, /NULL AS nte_customer_id/);
    assert.doesNotMatch(select.text, /LEFT JOIN public\.nte_customer/);
    assert.ok(warnings.some(function (message) {
      return /customer tenant column missing; contact account join fail-closed/.test(message);
    }));
  } finally {
    console.warn = origWarn;
  }
});

test("lookupContactsByEmails links a same-tenant contact keyed by cust_num", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  resetLookupSql();
  contactFixtures = [{ id: "contact-1", email: LOOKUP_EMAIL, nte_customer_id: "1001", tenant_id: LOOKUP_TENANT_ID }];
  customerFixtures = [{ id: "uuid-a", cust_num: "1001", tenant_id: LOOKUP_TENANT_ID }];
  const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
  assert.deepEqual(rows, [{ id: "contact-1", email: LOOKUP_EMAIL, nteCustomerId: "uuid-a" }]);
});

test("lookupContactsByEmails keeps one row and prefers the id match when two customers hit", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  resetLookupSql();
  contactFixtures = [{ id: "contact-1", email: LOOKUP_EMAIL, nte_customer_id: "uuid-x", tenant_id: LOOKUP_TENANT_ID }];
  customerFixtures = [
    { id: "uuid-y", cust_num: "uuid-x", tenant_id: LOOKUP_TENANT_ID },
    { id: "uuid-x", cust_num: "1001", tenant_id: LOOKUP_TENANT_ID },
  ];
  const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
  assert.deepEqual(rows, [{ id: "contact-1", email: LOOKUP_EMAIL, nteCustomerId: "uuid-x" }]);
});

test("lookupContactsByEmails book filter only narrows after the tenant LATERAL pick", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  resetLookupSql();
  contactFixtures = [{ id: "contact-1", email: LOOKUP_EMAIL, nte_customer_id: "uuid-x", tenant_id: LOOKUP_TENANT_ID }];
  customerFixtures = [
    { id: "uuid-x", cust_num: "9999", tenant_id: LOOKUP_TENANT_ID },
    { id: "uuid-y", cust_num: "uuid-x", tenant_id: LOOKUP_TENANT_ID },
  ];
  const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID, {
    role: "salesperson",
    salesmanKeys: ["H"],
    customerNums: ["uuid-x"],
  });
  assert.deepEqual(rows, []);
});

test("lookupContactsByEmails ties break on customer id after preferring an id match", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  resetLookupSql();
  contactFixtures = [{ id: "contact-1", email: LOOKUP_EMAIL, nte_customer_id: "1001", tenant_id: LOOKUP_TENANT_ID }];
  customerFixtures = [
    { id: "uuid-z", cust_num: "1001", tenant_id: LOOKUP_TENANT_ID },
    { id: "uuid-a", cust_num: "1001", tenant_id: LOOKUP_TENANT_ID },
  ];
  const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID);
  assert.deepEqual(rows, [{ id: "contact-1", email: LOOKUP_EMAIL, nteCustomerId: "uuid-a" }]);
});

test("lookupContactsByEmails drops the contact when the customer join misses under a book", async function () {
  const { lookupContactsByEmails } = await loadLookup();
  resetLookupSql();
  contactFixtures = [{ id: "contact-1", email: LOOKUP_EMAIL, nte_customer_id: "acct-inform", tenant_id: LOOKUP_TENANT_ID }];
  const rows = await lookupContactsByEmails([LOOKUP_EMAIL], LOOKUP_TENANT_ID, {
    role: "salesperson",
    salesmanKeys: ["H"],
    customerNums: ["1001"],
  });
  assert.deepEqual(rows, []);
  const select = lookupSelectCall();
  assert.ok(select);
  assert.match(select.text, /LEFT JOIN LATERAL/);
  assert.match(select.text, /LOWER\(TRIM\(COALESCE\(cust\.cust_num::text, ''\)\)\) IN /);
  assert.match(select.text, /cust\.id::text AS nte_customer_id/);
});

test("lookupContactsByEmails warns and fail-closes when the tenant column is missing", async function () {
  const { lookupContactsByEmails } = await loadLookup();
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
  } finally {
    console.warn = origWarn;
  }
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
