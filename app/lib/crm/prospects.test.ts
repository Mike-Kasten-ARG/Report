import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CRM_PROSPECT_CREATED_EVENT_TYPE } from "./prospectAudit";
import {
  CRM_PROSPECT_STORAGE,
  CRM_PROSPECT_STATUS_OPEN,
  CRM_PROSPECTS_TABLE,
  isProspectWriteParseError,
  mapCrmProspectRow,
  parseProspectWrite,
  prospectMatchesQuery,
} from "./prospectModel";
import {
  CRM_PROSPECTS_API_HREF,
  CRM_PROSPECTS_HREF,
  CRM_PROSPECT_QUERY_PARAM,
  crmProspectApiHref,
  crmProspectHref,
  crmProspectsHref,
  prospectIdFromParams,
  searchQueryFromParams,
} from "./prospectRoutes";
import { CRM_ACCOUNTS_HREF } from "./accountsRoutes";

const here = dirname(fileURLToPath(import.meta.url));

test("prospect UI lives on Accounts and APIs stay on /api/crm/prospects", function () {
  assert.equal(CRM_PROSPECTS_HREF, CRM_ACCOUNTS_HREF);
  assert.equal(CRM_PROSPECTS_HREF, "/crm/accounts");
  assert.equal(CRM_PROSPECTS_API_HREF, "/api/crm/prospects");
  assert.equal(CRM_PROSPECTS_TABLE, "public.crm_prospects");
  assert.equal(CRM_PROSPECT_STORAGE, "crm_prospects");
  assert.equal(CRM_PROSPECT_STATUS_OPEN, "open");
  assert.equal(CRM_PROSPECT_QUERY_PARAM, "prospect");
  assert.equal(crmProspectHref("p-1"), "/crm/accounts?prospect=p-1");
  assert.equal(crmProspectHref("a/b"), "/crm/accounts?prospect=a%2Fb");
  assert.equal(crmProspectHref("  "), "/crm/accounts");
  assert.equal(crmProspectApiHref("p-1"), "/api/crm/prospects/p-1");
  assert.equal(crmProspectsHref("acme"), "/crm/accounts?q=acme");
  assert.equal(searchQueryFromParams({ q: "  beta  " }), "beta");
  assert.equal(prospectIdFromParams({ prospect: "abc" }), "abc");
});

test("parseProspectWrite requires company name and validates email", function () {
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
  const companyOnly = parseProspectWrite({ company_name: "Beta Co" });
  assert.equal(isProspectWriteParseError(companyOnly), false);
  const missing = parseProspectWrite({ contactName: "Pat", notes: "no company" });
  assert.equal(isProspectWriteParseError(missing), true);
  if (isProspectWriteParseError(missing)) {
    assert.match(missing.error, /company/);
  }
  const badEmail = parseProspectWrite({ companyName: "Acme", email: "not-an-email" });
  assert.equal(isProspectWriteParseError(badEmail), true);
  assert.equal(isProspectWriteParseError(parseProspectWrite(null)), true);
});

test("mapCrmProspectRow uses locked crm_prospects columns", function () {
  const mapped = mapCrmProspectRow({
    id: "11111111-1111-4111-8111-111111111111",
    tenant_id: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    company_name: "NewCo",
    contact_name: "Jane",
    email: "j@new.co",
    phone: "555",
    notes: "Call back",
    status: "open",
    opportunity_id: null,
    converted_nte_customer_id: null,
    created_by: "mike",
    created_at: "2026-09-16T00:00:00.000Z",
    updated_at: "2026-09-16T00:00:00.000Z",
  });
  assert.equal(mapped && mapped.companyName, "NewCo");
  assert.equal(mapped && mapped.contactName, "Jane");
  assert.equal(mapped && mapped.status, "open");
  assert.equal(mapped && mapped.opportunityId, "");
  assert.equal(mapped && mapped.convertedNteCustomerId, "");
  assert.equal(mapped && mapped.storage, "crm_prospects");
  assert.equal(mapped && mapped.href, "/crm/accounts?prospect=11111111-1111-4111-8111-111111111111");
  assert.equal(mapped && prospectMatchesQuery(mapped, "jane"), true);
  assert.equal(mapped && prospectMatchesQuery(mapped, "zzz"), false);
  const converted = mapCrmProspectRow({
    id: "p2",
    company_name: "Acme",
    converted_nte_customer_id: "cust-9",
  });
  assert.equal(converted && converted.convertedAccountHref, "/crm/accounts/cust-9");
});

test("Path B persistence does not CREATE and does not write crm_opportunities", function () {
  const src = readFileSync(join(here, "prospects.ts"), "utf8");
  assert.doesNotMatch(src, /CREATE TABLE/i);
  assert.doesNotMatch(src, /createCrmOpportunity/);
  assert.doesNotMatch(src, /listCrmOpportunities/);
  assert.doesNotMatch(src, /from "\.\/opportunities"/);
  assert.match(src, /public\.crm_prospects/);
  assert.match(src, /INSERT INTO \$\{CRM_PROSPECTS_TABLE\}/);
  assert.match(src, /writeProspectCreatedAuditEvent/);
  assert.equal(CRM_PROSPECT_CREATED_EVENT_TYPE, "prospect.created");
  const model = readFileSync(join(here, "prospectModel.ts"), "utf8");
  assert.doesNotMatch(model, /from "\.\/opportunit/);
  assert.doesNotMatch(model, /CRM_PROSPECT_STAGE/);
});
