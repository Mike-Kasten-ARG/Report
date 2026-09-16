import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_PROSPECT_STAGE,
  CRM_PROSPECT_STORAGE,
  decodeProspectNotes,
  encodeProspectNotes,
  isProspectWriteParseError,
  matchAccountByNameOrNumber,
  parseProspectWrite,
  prospectFromOpportunity,
  prospectMatchesQuery,
  prospectOpportunityName,
  toOpportunityWrite,
} from "./prospectModel";
import {
  CRM_PROSPECTS_API_HREF,
  CRM_PROSPECTS_HREF,
  CRM_PROSPECTS_STAGE,
  CRM_PROSPECTS_TABLE_A,
  crmProspectApiHref,
  crmProspectHref,
  crmProspectsHref,
  searchQueryFromParams,
} from "./prospectRoutes";

test("prospect routes stay on /crm/prospects and Path A storage", function () {
  assert.equal(CRM_PROSPECTS_HREF, "/crm/prospects");
  assert.equal(CRM_PROSPECTS_API_HREF, "/api/crm/prospects");
  assert.equal(CRM_PROSPECTS_TABLE_A, "public.crm_opportunities");
  assert.equal(CRM_PROSPECTS_STAGE, "Lead");
  assert.equal(CRM_PROSPECT_STAGE, "Lead");
  assert.equal(CRM_PROSPECT_STORAGE, "crm_opportunities");
  assert.equal(crmProspectHref("p-1"), "/crm/prospects/p-1");
  assert.equal(crmProspectHref("a/b"), "/crm/prospects/a%2Fb");
  assert.equal(crmProspectHref("  "), CRM_PROSPECTS_HREF);
  assert.equal(crmProspectApiHref("p-1"), "/api/crm/prospects/p-1");
  assert.equal(crmProspectsHref("acme"), "/crm/prospects?q=acme");
  assert.equal(crmProspectsHref(""), CRM_PROSPECTS_HREF);
  assert.equal(searchQueryFromParams({ q: "  beta  " }), "beta");
});

test("parseProspectWrite requires contact or company and validates email", function () {
  const ok = parseProspectWrite({
    contactName: "Jane Doe",
    companyName: "Acme Supply",
    email: "jane@acme.com",
    phone: "555-0100",
    notes: "Met at show",
  });
  assert.equal(isProspectWriteParseError(ok), false);
  if (!isProspectWriteParseError(ok)) {
    assert.equal(ok.contactName, "Jane Doe");
    assert.equal(ok.companyName, "Acme Supply");
    assert.equal(ok.email, "jane@acme.com");
  }
  const companyOnly = parseProspectWrite({ account_name: "Beta Co" });
  assert.equal(isProspectWriteParseError(companyOnly), false);
  if (!isProspectWriteParseError(companyOnly)) {
    assert.equal(companyOnly.companyName, "Beta Co");
    assert.equal(companyOnly.contactName, "");
  }
  const missing = parseProspectWrite({ notes: "no names" });
  assert.equal(isProspectWriteParseError(missing), true);
  if (isProspectWriteParseError(missing)) {
    assert.match(missing.error, /contact name or company/);
  }
  const badEmail = parseProspectWrite({ contactName: "Pat", email: "not-an-email" });
  assert.equal(isProspectWriteParseError(badEmail), true);
  assert.equal(isProspectWriteParseError(parseProspectWrite(null)), true);
});

test("account match is unique exact name or account number only", function () {
  const accounts = [
    { nteCustomerId: "c1", name: "Acme Supply", accountNumber: "A-1001" },
    { nteCustomerId: "c2", name: "Acme East", accountNumber: "A-2002" },
    { nteCustomerId: "c3", name: "Beta", accountNumber: "B-9" },
  ];
  const byName = matchAccountByNameOrNumber("acme supply", accounts);
  assert.equal(byName && byName.nteCustomerId, "c1");
  const byNumber = matchAccountByNameOrNumber("A-1001", accounts);
  assert.equal(byNumber && byNumber.nteCustomerId, "c1");
  assert.equal(matchAccountByNameOrNumber("Acme", accounts), null);
  assert.equal(matchAccountByNameOrNumber("nope", accounts), null);
  assert.equal(matchAccountByNameOrNumber("", accounts), null);
  const dupes = [
    { nteCustomerId: "x", name: "Twin", accountNumber: "T-1" },
    { nteCustomerId: "y", name: "Twin", accountNumber: "T-2" },
  ];
  assert.equal(matchAccountByNameOrNumber("Twin", dupes), null);
});

test("Path A write packs company into opportunity name/notes and links when matched", function () {
  assert.equal(prospectOpportunityName({ companyName: "Acme", contactName: "Jane" }), "Acme — Jane");
  assert.equal(prospectOpportunityName({ companyName: "Acme", contactName: "" }), "Acme");
  assert.equal(prospectOpportunityName({ companyName: "", contactName: "Jane" }), "Jane");
  const unmatched = toOpportunityWrite(
    { contactName: "Jane", companyName: "NewCo", email: "j@new.co", phone: "555", notes: "Call back" },
    null
  );
  assert.equal(unmatched.stage, "Lead");
  assert.equal(unmatched.nteCustomerId, "");
  assert.equal(unmatched.name, "NewCo — Jane");
  assert.match(unmatched.notes, /\[crm-prospect v1\]/);
  assert.match(unmatched.notes, /companyName: NewCo/);
  assert.match(unmatched.notes, /accountMatch: unmatched/);
  assert.match(unmatched.notes, /Call back/);
  const linked = toOpportunityWrite(
    { contactName: "Pat", companyName: "Acme Supply", email: "", phone: "", notes: "" },
    { nteCustomerId: "c1", name: "Acme Supply", accountNumber: "A-1" }
  );
  assert.equal(linked.nteCustomerId, "c1");
  assert.match(linked.notes, /accountMatch: linked/);
});

test("prospect notes envelope round-trips and maps Lead opportunities", function () {
  const encoded = encodeProspectNotes({
    contactName: "Jane Doe",
    companyName: "Acme",
    email: "jane@acme.com",
    phone: "555-0100",
    accountMatch: "unmatched",
    notes: "Met at show",
  });
  const decoded = decodeProspectNotes(encoded);
  assert.equal(decoded.hasEnvelope, true);
  assert.equal(decoded.contactName, "Jane Doe");
  assert.equal(decoded.companyName, "Acme");
  assert.equal(decoded.email, "jane@acme.com");
  assert.equal(decoded.phone, "555-0100");
  assert.equal(decoded.accountMatch, "unmatched");
  assert.equal(decoded.notes, "Met at show");
  const mapped = prospectFromOpportunity({
    id: "opp-1",
    name: "Acme — Jane Doe",
    notes: encoded,
    stage: "Lead",
    nteCustomerId: "",
    accountName: "",
    accountHref: null,
    createdAt: "2026-09-16",
    updatedAt: "2026-09-16",
  });
  assert.equal(mapped && mapped.id, "opp-1");
  assert.equal(mapped && mapped.contactName, "Jane Doe");
  assert.equal(mapped && mapped.companyName, "Acme");
  assert.equal(mapped && mapped.accountMatch, "unmatched");
  assert.equal(mapped && mapped.href, "/crm/prospects/opp-1");
  assert.equal(mapped && mapped.storage, "crm_opportunities");
  assert.equal(mapped && prospectMatchesQuery(mapped, "jane"), true);
  assert.equal(mapped && prospectMatchesQuery(mapped, "zzz"), false);
  const legacy = prospectFromOpportunity({
    id: "opp-2",
    name: "Beta Co — Sam",
    notes: "walk-in",
    stage: "Lead",
    nteCustomerId: "c9",
    accountName: "Beta Co",
    accountHref: "/crm/accounts/c9",
    createdAt: "",
    updatedAt: "",
  });
  assert.equal(legacy && legacy.contactName, "Sam");
  assert.equal(legacy && legacy.companyName, "Beta Co");
  assert.equal(legacy && legacy.notes, "walk-in");
  assert.equal(legacy && legacy.accountMatch, "linked");
});
