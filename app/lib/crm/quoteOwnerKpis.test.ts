import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadDashQuoteOrderPanel } from "./dashQuoteOrder";
import { buildOpenOpportunitiesDash } from "./opportunitiesDash";
import type { CrmOpportunity } from "./opportunityModel";
import {
  isCompanyWideQuoteOwner,
  quotesForOwnerKpis,
  summarizeQuotesForOwner,
  type QuoteOwnerKpiRow,
} from "./quoteOwnerKpis";

const here = dirname(fileURLToPath(import.meta.url));

const SB_NUMS = ["sb-1", "sb-2", "sb-3"];
const H_NUMS = ["h-1", "h-2"];

function quote(partial: QuoteOwnerKpiRow & { id: string }): QuoteOwnerKpiRow {
  return {
    status: "open",
    converted: false,
    amount: 100,
    ...partial,
  };
}

/** Company book: 20 quotes / 12 converted. Sb owns 5 quotes / 3 converted. */
const BOOK: QuoteOwnerKpiRow[] = [
  quote({ id: "sb-c1", status: "converted", converted: true, custNum: "sb-1", salesman: "Sb" }),
  quote({ id: "sb-c2", status: "converted", converted: true, custNum: "sb-2", salesman: "Sb" }),
  quote({ id: "sb-c3", status: "converted", converted: true, custNum: "sb-3", salesman: "Sb" }),
  quote({ id: "sb-o1", status: "open", custNum: "sb-1", salesman: "Sb" }),
  quote({ id: "sb-e1", status: "expired", custNum: "sb-2", salesman: "Sb" }),
  quote({ id: "h-c1", status: "converted", converted: true, custNum: "h-1", salesman: "H" }),
  quote({ id: "h-c2", status: "converted", converted: true, custNum: "h-1", salesman: "H" }),
  quote({ id: "h-c3", status: "converted", converted: true, custNum: "h-2", salesman: "H" }),
  quote({ id: "h-c4", status: "converted", converted: true, custNum: "h-2", salesman: "H" }),
  quote({ id: "h-o1", status: "open", custNum: "h-1", salesman: "H" }),
  quote({ id: "ct-c1", status: "converted", converted: true, custNum: "ct-1", salesman: "Ct" }),
  quote({ id: "ct-c2", status: "converted", converted: true, custNum: "ct-1", salesman: "Ct" }),
  quote({ id: "ct-c3", status: "converted", converted: true, custNum: "ct-2", salesman: "Ct" }),
  quote({ id: "ct-c4", status: "converted", converted: true, custNum: "ct-2", salesman: "Ct" }),
  quote({ id: "ct-c5", status: "converted", converted: true, custNum: "ct-2", salesman: "Ct" }),
  quote({ id: "ct-o1", status: "open", custNum: "ct-1", salesman: "Ct" }),
  quote({ id: "ct-o2", status: "open", custNum: "ct-2", salesman: "Ct" }),
  quote({ id: "ct-e1", status: "expired", custNum: "ct-1", salesman: "Ct" }),
  quote({ id: "u-o1", status: "open", custNum: "u-1" }),
  quote({ id: "u-c1", status: "converted", converted: true, custNum: "u-1" }),
];

function convertedList(owner: string, assignedNums: string[]): QuoteOwnerKpiRow[] {
  const rows = quotesForOwnerKpis(BOOK, owner, assignedNums);
  const out: QuoteOwnerKpiRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].converted || rows[i].status === "converted") out.push(rows[i]);
  }
  return out;
}

/** Mutant A: owner filter dropped — KPIs stay company-wide. */
function summarizeQuotesForOwnerMutantDropFilter(opts: {
  quotes: QuoteOwnerKpiRow[];
  owner?: string | null;
  assignedNums?: string[] | null;
}) {
  return summarizeQuotesForOwner({ quotes: opts.quotes, owner: "", assignedNums: null });
}

test("Sb quote KPI converted equals Sb converted list; unfiltered equals company totals", function () {
  const sbList = convertedList("Sb", SB_NUMS);
  assert.equal(sbList.length, 3);
  const sb = summarizeQuotesForOwner({ quotes: BOOK, owner: "Sb", assignedNums: SB_NUMS });
  assert.equal(sb.converted, 3);
  assert.equal(sb.converted, sbList.length);
  assert.equal(sb.total, 5);
  assert.equal(sb.conversion.convertedCount, 3);
  assert.equal(sb.conversion.totalCount, 5);

  const all = summarizeQuotesForOwner({ quotes: BOOK, owner: "" });
  assert.equal(isCompanyWideQuoteOwner(""), true);
  assert.equal(isCompanyWideQuoteOwner("Sb"), false);
  assert.equal(all.converted, 13);
  assert.equal(all.total, 20);
  assert.equal(all.conversion.convertedCount, 13);
  assert.equal(all.conversion.totalCount, 20);

  const h = summarizeQuotesForOwner({ quotes: BOOK, owner: "H", assignedNums: H_NUMS });
  assert.equal(h.converted, convertedList("H", H_NUMS).length);
  assert.equal(h.converted, 4);
});

test("mutant: dropping the owner filter fails Sb KPI = Sb converted list", function () {
  const sbList = convertedList("Sb", SB_NUMS);
  const mutant = summarizeQuotesForOwnerMutantDropFilter({
    quotes: BOOK,
    owner: "Sb",
    assignedNums: SB_NUMS,
  });
  assert.equal(sbList.length, 3);
  assert.notEqual(mutant.converted, sbList.length);
  assert.equal(mutant.converted, 13);
  assert.equal(mutant.total, 20);
  const fixed = summarizeQuotesForOwner({ quotes: BOOK, owner: "Sb", assignedNums: SB_NUMS });
  assert.equal(fixed.converted, sbList.length);
});

test("Quotes list and summary SQL share the owner predicate; dash Quote → order uses it too", function () {
  const dash = readFileSync(join(here, "../../crm/opportunities/dash/page.tsx"), "utf8");
  const helper = readFileSync(join(here, "dashQuoteOrder.ts"), "utf8");
  const api = readFileSync(join(here, "../../api/crm/quotes/route.ts"), "utf8");
  const truth = readFileSync(join(here, "quoteTruth.ts"), "utf8");
  assert.match(dash, /loadDashQuoteOrderPanel/);
  assert.match(helper, /scopeForOwnerFilter/);
  assert.match(helper, /assignedNums:\s*narrowed\.assignedNums/);
  assert.match(helper, /owner:\s*opts\.owner/);
  assert.match(api, /assignedNums/);
  assert.match(api, /owner:\s*owner/);
  assert.match(truth, /warehouseOwnerWhere/);
  assert.match(truth, /warehouseQuoteWhere/);
  assert.doesNotMatch(truth + dash + api, /ALTER TABLE/i);
  assert.doesNotMatch(truth, /ALTER TABLE public\.nte_/i);
});

test("dash Quote → order owner=Sb matches Quotes page; empty owner is company-wide", function () {
  const dash = readFileSync(join(here, "../../crm/opportunities/dash/page.tsx"), "utf8");
  const helper = readFileSync(join(here, "dashQuoteOrder.ts"), "utf8");
  const api = readFileSync(join(here, "../../api/crm/quotes/route.ts"), "utf8");
  assert.match(dash, /loadDashQuoteOrderPanel/);
  assert.match(helper, /scopeForOwnerFilter/);
  assert.match(helper, /assignedNums:\s*narrowed\.assignedNums/);
  assert.match(helper, /owner:\s*opts\.owner/);
  assert.match(api, /assignedNums:\s*narrowed\.assignedNums/);
  assert.match(api, /owner:\s*owner/);

  const quotesSb = summarizeQuotesForOwner({ quotes: BOOK, owner: "Sb", assignedNums: SB_NUMS });
  const dashSb = summarizeQuotesForOwner({ quotes: BOOK, owner: "Sb", assignedNums: SB_NUMS });
  assert.equal(dashSb.converted, quotesSb.converted);
  assert.equal(dashSb.total, quotesSb.total);
  assert.equal(dashSb.converted, 3);
  assert.equal(dashSb.total, 5);

  const quotesAll = summarizeQuotesForOwner({ quotes: BOOK, owner: "" });
  const dashAll = summarizeQuotesForOwner({ quotes: BOOK, owner: "", assignedNums: null });
  assert.equal(dashAll.converted, quotesAll.converted);
  assert.equal(dashAll.converted, 13);
  assert.equal(dashAll.total, 20);
  assert.notEqual(dashSb.converted, dashAll.converted);
  assert.notEqual(dashSb.total, dashAll.total);
});

test("mutant: dropping dash owner narrowing keeps Quote → order company-wide", function () {
  function mutantDashSummary() {
    return summarizeQuotesForOwner({ quotes: BOOK, owner: "", assignedNums: null });
  }
  const dashSb = summarizeQuotesForOwner({ quotes: BOOK, owner: "Sb", assignedNums: SB_NUMS });
  const mutant = mutantDashSummary();
  assert.equal(dashSb.converted, 3);
  assert.equal(dashSb.total, 5);
  assert.equal(mutant.converted, 13);
  assert.equal(mutant.total, 20);
  assert.notEqual(mutant.converted, dashSb.converted);
  const helper = readFileSync(join(here, "dashQuoteOrder.ts"), "utf8");
  assert.match(helper, /assignedNums:\s*narrowed\.assignedNums/);
  assert.match(helper, /scopeForOwnerFilter/);
});

test("failed scopeForOwnerFilter degrades Quote → order only; the dash still renders", async function () {
  const page = readFileSync(join(here, "../../crm/opportunities/dash/page.tsx"), "utf8");
  assert.match(page, /loadDashQuoteOrderPanel/);
  assert.match(page, /buildOpenOpportunitiesDash/);
  assert.match(page, /OpportunitiesKpiStrip/);
  assert.match(page, /quoteConversionError/);
  assert.doesNotMatch(page, /await scopeForOwnerFilter/);
  const helper = readFileSync(join(here, "dashQuoteOrder.ts"), "utf8");
  assert.match(helper, /try \{/);
  assert.match(helper, /scopeForOwnerFilter/);
  assert.match(helper, /\[crm-dash-quotes\]/);

  const orig = console.error;
  console.error = function () {};
  let panel;
  try {
    panel = await loadDashQuoteOrderPanel({
      tenantId: "00000000-0000-4000-8000-000000000001",
      scope: { role: "master", salesmanKeys: null, customerNums: null },
      owner: "Sb",
      lookupOwnerScope: async function () {
        throw new Error("owner book lookup failed");
      },
    });
  } finally {
    console.error = orig;
  }
  assert.equal(panel.ready, false);
  assert.match(panel.error, /owner book lookup failed|Failed to load quote conversion/);
  assert.equal(panel.conversion.convertedCount, 0);
  assert.equal(panel.conversion.totalCount, 0);

  const dash = buildOpenOpportunitiesDash([
    {
      id: "open-1",
      nteCustomerId: "c1",
      accountName: "Acme",
      accountHref: "/crm/accounts/c1",
      contactId: "",
      name: "Open deal",
      stage: "Quote",
      stageRaw: "Quote",
      amount: 1000,
      closeDate: "2026-10-30",
      probability: null,
      owner: "Sb",
      notes: "",
      lostReason: "",
      nextAction: "",
      nextActionDue: "",
      quoteCount: 0,
      createdAt: "2026-09-01",
      updatedAt: "2026-09-01",
    } as CrmOpportunity,
  ]);
  assert.equal(dash.totalOpen.count, 1);
  assert.equal(dash.totalOpen.amount, 1000);
  assert.ok(dash.openOpportunities.length > 0);
});
