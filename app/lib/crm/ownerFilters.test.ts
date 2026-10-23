import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  accountMatchesOwnerFilter,
  canonicalCrmOwnerKey,
  crmOwnerChips,
  displayCrmOwner,
  isCrmRoleOwnerLabel,
  opportunityMatchesOwnerFilter,
  ownerFilterFromParams,
  ownerMatchesFilter,
  parseOwnerFilterParam,
  quoteMatchesOwnerFilter,
} from "./ownerFilters";
import { crmAccountsHref } from "./accountsRoutes";
import { crmOpportunitiesDashHref, crmOpportunitiesHref, crmQuotesHref } from "./opportunityRoutes";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("owner chips are H / Ct / Sb / Unassigned — never Master", function () {
  assert.equal(isCrmRoleOwnerLabel("Master"), true);
  assert.equal(isCrmRoleOwnerLabel("*"), true);
  assert.equal(isCrmRoleOwnerLabel("H"), false);
  assert.equal(canonicalCrmOwnerKey("master"), "");
  assert.equal(canonicalCrmOwnerKey("*"), "");
  assert.equal(canonicalCrmOwnerKey("h"), "H");
  assert.equal(canonicalCrmOwnerKey("CT"), "Ct");
  assert.equal(canonicalCrmOwnerKey("sb"), "Sb");
  assert.equal(canonicalCrmOwnerKey(""), "Unassigned");
  assert.equal(canonicalCrmOwnerKey("Unassigned"), "Unassigned");
  assert.equal(displayCrmOwner(""), "Unassigned");
  assert.equal(displayCrmOwner("Master"), "Unassigned");
  assert.equal(displayCrmOwner("H"), "H");
  assert.equal(parseOwnerFilterParam("all"), "");
  assert.equal(parseOwnerFilterParam("Master"), "");
  assert.equal(parseOwnerFilterParam("Ct"), "Ct");
  assert.equal(ownerFilterFromParams({ owner: "Sb" }), "Sb");
});

test("salesperson sees assigned owners; manager team; admin adds Unassigned", function () {
  const sales = { role: "salesperson" as const, salesmanKeys: ["H"], customerNums: ["1001"] };
  const manager = { role: "manager" as const, salesmanKeys: ["H", "Ct", "Sb"], customerNums: ["1001"] };
  const admin = { role: "master" as const, salesmanKeys: null, customerNums: null };
  assert.deepEqual(
    crmOwnerChips(sales).map(function (chip) {
      return chip.key;
    }),
    ["", "H"]
  );
  assert.deepEqual(
    crmOwnerChips(manager).map(function (chip) {
      return chip.key;
    }),
    ["", "H", "Ct", "Sb"]
  );
  assert.deepEqual(
    crmOwnerChips(admin).map(function (chip) {
      return chip.key;
    }),
    ["", "H", "Ct", "Sb", "Unassigned"]
  );
  assert.equal(
    crmOwnerChips(admin).some(function (chip) {
      return /master/i.test(chip.label);
    }),
    false
  );
});

test("owner filter matches Inform codes and hides Unassigned from a salesperson book", function () {
  const sales = { role: "salesperson" as const, salesmanKeys: ["H", "Ct"], customerNums: ["1001"] };
  assert.equal(ownerMatchesFilter("H", "H"), true);
  assert.equal(ownerMatchesFilter("h", "H"), true);
  assert.equal(ownerMatchesFilter("Sb", "H"), false);
  assert.equal(ownerMatchesFilter("", "Unassigned"), true);
  assert.equal(ownerMatchesFilter("H", "Unassigned"), false);
  assert.equal(opportunityMatchesOwnerFilter({ owner: "H" }, "H", sales), true);
  assert.equal(opportunityMatchesOwnerFilter({ owner: "Sb" }, "Sb", sales), false);
  assert.equal(opportunityMatchesOwnerFilter({ owner: "Unassigned" }, "Unassigned", sales), true);
  assert.equal(accountMatchesOwnerFilter({ salesman: "Ct", informCustomerId: "2002" }, "Ct"), true);
  assert.equal(accountMatchesOwnerFilter({ salesman: "", informCustomerId: "9" }, "Unassigned", ["1001"]), true);
  assert.equal(accountMatchesOwnerFilter({ salesman: "", informCustomerId: "1001" }, "Unassigned", ["1001"]), false);
  assert.equal(quoteMatchesOwnerFilter({ custNum: "1001" }, "H", ["1001"]), true);
  assert.equal(quoteMatchesOwnerFilter({ custNum: "9" }, "H", ["1001"]), false);
});

test("list hrefs keep owner=H|Ct|Sb|Unassigned", function () {
  assert.equal(crmOpportunitiesHref({ owner: "H" }), "/crm/opportunities?owner=H");
  assert.equal(crmOpportunitiesDashHref({ owner: "Unassigned" }), "/crm/opportunities/dash?owner=Unassigned");
  assert.equal(crmQuotesHref({ status: "open", owner: "Ct" }), "/crm/quotes?status=open&owner=Ct");
  assert.equal(crmAccountsHref({ owner: "Sb" }), "/crm/accounts?owner=Sb");
});

test("CRM mode screens wire owner chips and import crmAcl", function () {
  const accounts = read("app/crm/accounts/AccountsSearchForm.tsx");
  const opps = read("app/crm/opportunities/OpportunitySearchForm.tsx");
  const quotes = read("app/crm/quotes/QuotesSearchForm.tsx");
  const home = read("app/crm/page.tsx");
  const homeDesk = read("app/components/crm/CrmHomeDesk.tsx");
  const dash = read("app/crm/opportunities/dash/page.tsx");
  const table = read("app/crm/opportunities/OpenOpportunitiesTable.tsx");
  const chips = read("app/components/crm/CrmOwnerFilterChips.tsx");
  const ownerMod = read("app/lib/crm/ownerFilters.ts");
  assert.match(accounts, /CrmOwnerFilterChips/);
  assert.match(opps, /CrmOwnerFilterChips/);
  assert.match(quotes, /CrmOwnerFilterChips/);
  assert.match(dash, /CrmOwnerFilterChips/);
  assert.match(home, /ownerFilterFromParams/);
  assert.match(homeDesk, /CrmOwnerFilterChips/);
  assert.match(table, /displayCrmOwner/);
  assert.doesNotMatch(table, /displayPersonName/);
  assert.match(chips, /crm-owner-filter/);
  assert.match(ownerMod, /from "\.\.\/auth\/crmAcl"/);
  assert.doesNotMatch(ownerMod + accounts + opps + quotes, /commission/i);
  assert.doesNotMatch(ownerMod, /ALTER TABLE/i);
  assert.doesNotMatch(ownerMod, /NTE_\*/);
});
