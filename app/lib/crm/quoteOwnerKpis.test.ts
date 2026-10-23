import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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

test("Manager Dashboard and Quotes pass the owner chip into quote KPI SQL", function () {
  const dash = readFileSync(join(here, "../../crm/opportunities/dash/page.tsx"), "utf8");
  const api = readFileSync(join(here, "../../api/crm/quotes/route.ts"), "utf8");
  const truth = readFileSync(join(here, "quoteTruth.ts"), "utf8");
  const home = readFileSync(join(here, "loadHomepage.ts"), "utf8");
  assert.match(dash, /summarizeWarehouseQuotes/);
  assert.match(dash, /assignedNums/);
  assert.match(dash, /owner:\s*owner/);
  assert.match(api, /assignedNums/);
  assert.match(api, /summarizeQuotesForOwner|quoteMatchesOwnerFilter/);
  assert.match(truth, /parseOwnerFilterParam/);
  assert.match(truth, /assignedNums/);
  assert.match(home, /owner/);
  assert.match(home, /assignedNums/);
  assert.doesNotMatch(truth + dash + api, /ALTER TABLE/i);
  assert.doesNotMatch(truth, /ALTER TABLE public\.nte_/i);
});
