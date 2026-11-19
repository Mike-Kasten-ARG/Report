import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  contactIdAfterAccountChange,
  CRM_ACCOUNT_RECENT_CLOSED_LIMIT,
  OPPORTUNITY_CONTACT_ACCOUNT_ERROR,
  OPPORTUNITY_CONTACT_LOAD_ERROR,
  OPPORTUNITY_CONTACT_MISSING_ERROR,
  OPPORTUNITY_CONTACT_NEEDS_ACCOUNT_ERROR,
  opportunityContactAccountError,
  opportunityContactDetailLines,
  opportunityContactLabel,
  opportunityContactMatchesQuery,
  opportunityContactOnAccount,
  opportunityMatchesAccount,
  selectAccountOpportunities,
} from "./accountOpportunities";
import { isWriteParseError, parseOpportunityWrite, type CrmOpportunity } from "./opportunityModel";
import {
  accountIdFromOpportunityParams,
  CRM_OPPORTUNITIES_ACCOUNT_PARAM,
  CRM_OPPORTUNITIES_HREF,
  CRM_OPPORTUNITIES_NEW_PARAM,
  crmNewOpportunityHref,
  newOpportunityFromParams,
} from "./opportunityRoutes";
import {
  assertOpportunityContactOnAccount,
  nextOpportunityContactCheck,
} from "./opportunityContactGuard";

function opp(partial: Partial<CrmOpportunity> & Pick<CrmOpportunity, "id" | "name" | "stage">): CrmOpportunity {
  return {
    nteCustomerId: "",
    accountName: "",
    accountHref: null,
    contactId: "",
    stageRaw: partial.stage,
    amount: null,
    closeDate: "",
    probability: null,
    owner: "",
    notes: "",
    lostReason: "",
    nextAction: "",
    nextActionDue: "",
    quoteCount: 0,
    createdAt: "",
    updatedAt: "",
    ...partial,
  };
}

test("selectAccountOpportunities keeps open deals and a recent closed tail for one account", function () {
  const rows = [
    opp({ id: "o1", name: "Later open", stage: "Lead", nteCustomerId: "net", closeDate: "2026-12-01" }),
    opp({ id: "o2", name: "Soon open", stage: "Quote", nteCustomerId: "net", closeDate: "2026-10-01" }),
    opp({ id: "o3", name: "Old won", stage: "Won", nteCustomerId: "net", closeDate: "2025-01-01" }),
    opp({ id: "o4", name: "Recent lost", stage: "Lost", nteCustomerId: "net", closeDate: "2026-09-15" }),
    opp({ id: "o5", name: "Other account", stage: "Lead", nteCustomerId: "other", closeDate: "2026-10-02" }),
    opp({ id: "o6", name: "Blank account", stage: "Quote", nteCustomerId: "", closeDate: "2026-10-03" }),
  ];
  const listed = selectAccountOpportunities(rows, "net", { closedLimit: 1 });
  assert.deepEqual(
    listed.open.map(function (row) {
      return row.id;
    }),
    ["o2", "o1"]
  );
  assert.deepEqual(
    listed.recentClosed.map(function (row) {
      return row.id;
    }),
    ["o4"]
  );
  assert.equal(listed.rows.length, 3);
  assert.equal(opportunityMatchesAccount(rows[0], "net"), true);
  assert.equal(opportunityMatchesAccount(rows[4], "net"), false);
  assert.equal(selectAccountOpportunities(rows, "").rows.length, 0);
  assert.equal(selectAccountOpportunities([], "net").rows.length, 0);
  assert.equal(CRM_ACCOUNT_RECENT_CLOSED_LIMIT, 8);
});

test("new opportunity href prefills the selected account on the pipeline form", function () {
  assert.equal(crmNewOpportunityHref("0000238"), CRM_OPPORTUNITIES_HREF + "?new=1&nteCustomerId=0000238");
  assert.equal(crmNewOpportunityHref("Acme / East"), CRM_OPPORTUNITIES_HREF + "?new=1&nteCustomerId=Acme+%2F+East");
  assert.equal(crmNewOpportunityHref(""), CRM_OPPORTUNITIES_HREF + "?new=1");
  assert.equal(CRM_OPPORTUNITIES_ACCOUNT_PARAM, "nteCustomerId");
  assert.equal(CRM_OPPORTUNITIES_NEW_PARAM, "new");
  assert.equal(accountIdFromOpportunityParams({ nteCustomerId: "  0000238  " }), "0000238");
  assert.equal(accountIdFromOpportunityParams({}), "");
  assert.equal(accountIdFromOpportunityParams({ nteCustomerId: "undefined" }), "");
  assert.equal(accountIdFromOpportunityParams({ nteCustomerId: "null" }), "");
  assert.equal(accountIdFromOpportunityParams({ nteCustomerId: "x".repeat(201) }), "");
  assert.doesNotMatch(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), "opportunityRoutes.ts"), "utf8"),
    /searchParams\.nte_customer_id|searchParams\.account\b/
  );
  assert.equal(newOpportunityFromParams({ new: "1" }), true);
  assert.equal(newOpportunityFromParams({ new: ["true"] }), true);
  assert.equal(newOpportunityFromParams({ new: "0" }), false);
});

test("opportunity contact picker scopes to the account and resets when the account changes", function () {
  const ada = { id: "c-ada", name: "Ada Buyer", email: "ada@net.test", title: "Buyer", nteCustomerId: "net" };
  const pat = { id: "c-pat", name: "Pat Store", email: "pat@other.test", nteCustomerId: "other" };
  assert.equal(opportunityContactOnAccount(ada, "net"), true);
  assert.equal(opportunityContactOnAccount(pat, "net"), false);
  assert.equal(opportunityContactOnAccount(ada, ""), false);
  assert.equal(opportunityContactMatchesQuery(ada, "ada"), true);
  assert.equal(opportunityContactMatchesQuery(ada, "buyer"), true);
  assert.equal(opportunityContactMatchesQuery(ada, "net.test"), true);
  assert.equal(opportunityContactMatchesQuery(ada, "zzz"), false);
  assert.equal(opportunityContactLabel(ada), "Ada Buyer");
  assert.equal(contactIdAfterAccountChange({ previousAccountId: "net", nextAccountId: "net", contactId: "c-ada" }), "c-ada");
  assert.equal(
    contactIdAfterAccountChange({
      previousAccountId: "net",
      nextAccountId: "other",
      contactId: "c-ada",
      contactAccountId: "net",
    }),
    ""
  );
  assert.equal(
    contactIdAfterAccountChange({
      previousAccountId: "net",
      nextAccountId: "other",
      contactId: "c-pat",
      contactAccountId: "other",
    }),
    "c-pat"
  );
  assert.equal(contactIdAfterAccountChange({ previousAccountId: "net", nextAccountId: "", contactId: "c-ada" }), "");
  assert.equal(opportunityContactAccountError({ contactId: "", accountId: "net" }), "");
  assert.equal(
    opportunityContactAccountError({ contactId: "c-ada", accountId: "" }),
    OPPORTUNITY_CONTACT_NEEDS_ACCOUNT_ERROR
  );
  assert.equal(
    opportunityContactAccountError({ contactId: "c-ada", accountId: "net", contactFound: false }),
    OPPORTUNITY_CONTACT_MISSING_ERROR
  );
  assert.equal(
    opportunityContactAccountError({ contactId: "c-ada", accountId: "net", contactAccountId: "other" }),
    OPPORTUNITY_CONTACT_ACCOUNT_ERROR
  );
  assert.equal(
    opportunityContactAccountError({ contactId: "c-ada", accountId: "net", contactAccountId: "net", contactFound: true }),
    ""
  );
  const lines = opportunityContactDetailLines({ name: "Ada Buyer", title: "Buyer", phone: "555-0100", email: "ada@net.test" });
  assert.equal(lines && lines.name, "Ada Buyer");
  assert.equal(lines && lines.title, "Buyer");
  assert.equal(lines && lines.phone, "555-0100");
  assert.equal(opportunityContactDetailLines(null), null);
});

test("parseOpportunityWrite saves and clears contactId on create and edit bodies", function () {
  const created = parseOpportunityWrite({
    name: "NET POWER switchgear",
    nteCustomerId: "0000238",
    contactId: "c-ada",
  });
  assert.equal(isWriteParseError(created), false);
  if (!isWriteParseError(created)) {
    assert.equal(created.contactId, "c-ada");
    assert.equal(created.nteCustomerId, "0000238");
  }
  const snake = parseOpportunityWrite({
    name: "NET POWER switchgear",
    nte_customer_id: "0000238",
    contact_id: "c-pat",
  });
  assert.equal(isWriteParseError(snake), false);
  if (!isWriteParseError(snake)) assert.equal(snake.contactId, "c-pat");
  const cleared = parseOpportunityWrite({ name: "Keep name", contactId: "" }, { requireName: false });
  assert.equal(isWriteParseError(cleared), false);
  if (!isWriteParseError(cleared)) assert.equal(cleared.contactId, "");
});

test("contact guard returns 400s and a logged 500, including account-only PATCH", async function () {
  const ada = { contact: { id: "c-ada", nteCustomerId: "net" } };
  const accountOnly = nextOpportunityContactCheck({
    fields: ["nteCustomerId"],
    parsedAccountId: "other",
    existingContactId: "c-ada",
    existingAccountId: "net",
  });
  assert.deepEqual(accountOnly, { contactId: "c-ada", nteCustomerId: "other" });
  const mismatch = await assertOpportunityContactOnAccount({
    tenantId: "t1",
    contactId: accountOnly && accountOnly.contactId,
    nteCustomerId: accountOnly && accountOnly.nteCustomerId,
    loadContact: async function () {
      return ada;
    },
  });
  assert.deepEqual(mismatch, { error: OPPORTUNITY_CONTACT_ACCOUNT_ERROR, status: 400 });
  const missing = await assertOpportunityContactOnAccount({
    tenantId: "t1",
    contactId: "c-gone",
    nteCustomerId: "net",
    loadContact: async function () {
      return null;
    },
  });
  assert.deepEqual(missing, { error: OPPORTUNITY_CONTACT_MISSING_ERROR, status: 400 });
  const needsAccount = await assertOpportunityContactOnAccount({
    tenantId: "t1",
    contactId: "c-ada",
    nteCustomerId: "",
    loadContact: async function () {
      throw new Error("should not load");
    },
  });
  assert.deepEqual(needsAccount, { error: OPPORTUNITY_CONTACT_NEEDS_ACCOUNT_ERROR, status: 400 });
  const loadFail = await assertOpportunityContactOnAccount({
    tenantId: "t1",
    contactId: "c-ada",
    nteCustomerId: "net",
    loadContact: async function () {
      throw new Error("crm db down");
    },
  });
  assert.deepEqual(loadFail, { error: OPPORTUNITY_CONTACT_LOAD_ERROR, status: 500 });
  const ok = await assertOpportunityContactOnAccount({
    tenantId: "t1",
    contactId: "c-ada",
    nteCustomerId: "net",
    loadContact: async function () {
      return ada;
    },
  });
  assert.equal(ok, null);
});

test("opportunity editor and account page wire contact picker plus account opportunities", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const editor = readFileSync(join(here, "../../crm/opportunities/OpportunityEditor.tsx"), "utf8");
  const picker = readFileSync(join(here, "../../components/crm/OpportunityContactPicker.tsx"), "utf8");
  const pipeline = readFileSync(join(here, "../../crm/opportunities/page.tsx"), "utf8");
  const detail = readFileSync(join(here, "../../crm/opportunities/[id]/page.tsx"), "utf8");
  const account = readFileSync(join(here, "../../crm/accounts/[id]/page.tsx"), "utf8");
  const section = readFileSync(join(here, "../../components/crm/AccountOpportunitiesSection.tsx"), "utf8");
  const loader = readFileSync(join(here, "opportunities.ts"), "utf8");
  const createApi = readFileSync(join(here, "../../api/crm/opportunities/route.ts"), "utf8");
  const patchApi = readFileSync(join(here, "../../api/crm/opportunities/[id]/route.ts"), "utf8");
  const guard = readFileSync(join(here, "opportunityContactGuard.ts"), "utf8");

  assert.match(editor, /OpportunityContactPicker/);
  assert.match(editor, /contactId: contactId/);
  assert.match(editor, /contactIdAfterAccountChange/);
  assert.match(editor, /initialNteCustomerId/);
  assert.match(picker, /fetchCrmContacts/);
  assert.match(picker, /nteCustomerId: nteCustomerId/);
  assert.match(picker, /q: debounced/);
  assert.doesNotMatch(picker, /opportunityContactMatchesQuery/);
  assert.match(picker, /pageSize: CRM_OPPORTUNITY_CONTACT_PAGE_SIZE/);
  assert.match(picker, /Clear/);
  assert.match(picker, /data-crm-slot="opportunity-contact-picker"/);
  assert.match(pipeline, /initialNteCustomerId=\{prefillAccountId\}/);
  assert.match(pipeline, /initialOpen=\{openNew \|\| !!prefillAccountId\}/);
  assert.match(detail, /initialContactName=\{contactName\}/);
  assert.match(detail, /loadCrmContact/);
  assert.match(detail, /Contact not found/);
  assert.match(account, /AccountOpportunitiesSection/);
  assert.match(account, /selectAccountOpportunities/);
  assert.match(account, /listCrmOpportunities/);
  assert.match(account, /nteCustomerId: nteCustomerId/);
  assert.match(account, /failed to load opportunities/);
  assert.match(account, /loadError=\{opportunitiesError\}/);
  assert.match(account, /PrepThisMeetingButton/);
  assert.match(section, /loadError/);
  assert.match(section, /CrmUiError/);
  assert.match(editor, /New opportunity/);
  assert.match(section, /crmNewOpportunityHref/);
  assert.match(section, /New opportunity/);
  const prepAt = account.indexOf("PrepThisMeetingButton");
  const sectionAt = account.indexOf("<AccountOpportunitiesSection");
  assert.ok(prepAt >= 0 && sectionAt > prepAt);
  assert.match(section, /data-crm-slot="account-opportunities"/);
  assert.match(section, /text-m-text/);
  assert.match(section, /text-sm text-white\/90/);
  assert.match(section, /lg:text-white\/90/);
  assert.match(picker, /text-m-text/);
  assert.doesNotMatch(picker, /text-white/);
  assert.match(section, /CrmEmptyState/);
  assert.match(section, /crmOpportunityHref/);
  assert.doesNotMatch(section, /OpportunityEditor/);
  assert.doesNotMatch(section, /PrepThisMeetingButton/);
  assert.match(loader, /if \(has\("contactId"\) && cols\.contactId\)/);
  assert.match(loader, /if \(cols\.contactId && opts\.write\.contactId\)/);
  assert.match(loader, /opts\.nteCustomerId/);
  assert.match(createApi, /assertOpportunityContactOnAccount/);
  assert.match(createApi, /status: contactErr\.status/);
  assert.match(patchApi, /assertOpportunityContactOnAccount/);
  assert.match(patchApi, /status: contactErr\.status/);
  const scopeAt = patchApi.indexOf("Account not in your book");
  const guardAt = patchApi.indexOf("const contactErr = await assertOpportunityContactOnAccount");
  assert.ok(scopeAt >= 0 && guardAt > scopeAt);
  assert.match(guard, /tenant-scoped[\s\S]*not book-scoped/);
  assert.match(guard, /companyTag: opts\.companyTag/);
  assert.match(createApi, /assertOpportunityContactOnAccount\(\{[\s\S]*companyTag: gated\.companyTag/);
  assert.match(patchApi, /assertOpportunityContactOnAccount\(\{[\s\S]*companyTag: gated\.companyTag/);
  assert.match(picker, /No contact/);
  assert.doesNotMatch(editor + picker + section, /ALTER TABLE/i);
  assert.doesNotMatch(account, /ALTER TABLE public\.nte_/i);
});
