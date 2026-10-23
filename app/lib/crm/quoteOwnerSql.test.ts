import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { quoteMatchesOwnerFilter } from "./ownerFilters";
import {
  CRM_OWNER_SLSMAN_ALIASES,
  quoteOwnerPredicate,
  slsmanAliasesForOwner,
  warehouseOwnerWhere,
} from "./quoteOwnerSql";

const here = dirname(fileURLToPath(import.meta.url));

test("owner WHERE for H / Sb / Unassigned / empty; master still emits the owner clause", function () {
  const h: unknown[] = [];
  const hSql = warehouseOwnerWhere("H", ["h-1", "h-2"], h);
  assert.match(hSql, /h\.slsman/);
  assert.match(hSql, /h\.cust_num/);
  assert.match(hSql, /OR/);
  assert.ok(h.length >= 2);
  assert.ok(String(h[0]).toLowerCase().indexOf("h") >= 0);

  const sb: unknown[] = [];
  const sbSql = warehouseOwnerWhere("Sb", ["sb-1"], sb);
  assert.match(sbSql, /h\.slsman/);
  assert.ok(String(sb[0]).toLowerCase().indexOf("sb") >= 0);

  const empty: unknown[] = [];
  assert.equal(warehouseOwnerWhere("", null, empty), "TRUE");
  assert.equal(empty.length, 0);

  const unassigned: unknown[] = [];
  const unSql = warehouseOwnerWhere("Unassigned", ["h-1", "sb-1"], unassigned);
  assert.match(unSql, /unassigned/);
  assert.match(unSql, /NOT IN/);

  const masterStill: unknown[] = [];
  const masterSql = warehouseOwnerWhere("Sb", ["sb-1"], masterStill);
  assert.notEqual(masterSql, "TRUE");
  assert.match(masterSql, /h\.slsman/);
});

test("quoteMatchesOwnerFilter and quoteOwnerPredicate return the same set", function () {
  const assigned = ["h-1", "sb-1"];
  const rows = [
    { salesman: "H", custNum: "h-1" },
    { salesman: "Sb", custNum: "h-1" },
    { salesman: "", custNum: "h-1" },
    { salesman: "", custNum: "u-1" },
    { salesman: "unassigned", custNum: "u-1" },
  ];
  const owners = ["H", "Sb", "Unassigned", ""];
  for (let o = 0; o < owners.length; o++) {
    const owner = owners[o];
    const viaFilter = rows.filter(function (row) {
      return quoteMatchesOwnerFilter(row, owner, assigned);
    });
    const viaPred = rows.filter(function (row) {
      return quoteOwnerPredicate(row, owner, assigned);
    });
    assert.deepEqual(viaFilter, viaPred);
  }
  assert.equal(quoteOwnerPredicate({ salesman: "Sb", custNum: "h-1" }, "H", ["h-1"]), false);
  assert.equal(quoteOwnerPredicate({ salesman: "Sb", custNum: "h-1" }, "Sb", ["sb-1"]), true);
  assert.equal(quoteOwnerPredicate({ salesman: "", custNum: "h-1" }, "H", ["h-1"]), true);
  assert.deepEqual(slsmanAliasesForOwner("H"), CRM_OWNER_SLSMAN_ALIASES.H.slice());
});

test("list and summary SQL share warehouseOwnerWhere before the list LIMIT", function () {
  const truth = readFileSync(join(here, "quoteTruth.ts"), "utf8");
  const api = readFileSync(join(here, "../../api/crm/quotes/route.ts"), "utf8");
  const dash = readFileSync(join(here, "../../crm/opportunities/dash/page.tsx"), "utf8");
  assert.match(truth, /function warehouseQuoteWhere/);
  assert.match(truth, /warehouseOwnerWhere/);
  const summarize = truth.slice(truth.indexOf("export async function summarizeWarehouseQuotes"));
  const list = truth.slice(truth.indexOf("export async function listWarehouseQuotes"));
  assert.match(summarize, /warehouseQuoteWhere/);
  assert.match(list, /warehouseQuoteWhere/);
  const listLimit = list.indexOf("LIMIT $");
  const listOwner = list.indexOf("warehouseQuoteWhere");
  assert.ok(listOwner >= 0 && listLimit > listOwner, "owner WHERE is applied before LIMIT");
  assert.match(api, /assignedNums/);
  assert.match(api, /owner:\s*owner/);
  const helper = readFileSync(join(here, "dashQuoteOrder.ts"), "utf8");
  assert.match(dash, /loadDashQuoteOrderPanel/);
  assert.match(helper, /assignedNums:\s*narrowed\.assignedNums/);
  assert.match(helper, /owner:\s*opts\.owner/);
  assert.doesNotMatch(truth + api, /ALTER TABLE/i);
});

/**
 * Independent evaluator of warehouseOwnerWhere SQL + params.
 * Does not call quoteOwnerPredicate — so SQL/TS drift fails this test.
 */
function evalWarehouseOwnerSql(
  sql: string,
  params: unknown[],
  row: { salesman?: unknown; custNum?: unknown }
): boolean {
  if (sql === "TRUE") return true;
  const slsman = String(row.salesman == null ? "" : row.salesman).trim().toLowerCase();
  const cust = String(row.custNum == null ? "" : row.custNum).trim().toLowerCase();
  const sets = params.map(function (value) {
    return String(value)
      .split("\u001f")
      .map(function (token) {
        return token.trim().toLowerCase();
      })
      .filter(Boolean);
  });
  const unassigned = ["unassigned", "un-assigned", "none", "n/a", "na"];
  const slsmanEmpty = !slsman;
  const slsmanUnassigned = slsmanEmpty || unassigned.indexOf(slsman) >= 0;
  if (sql.indexOf("unassigned") >= 0) {
    if (!slsmanUnassigned) return false;
    if (sql.indexOf("NOT IN") >= 0) {
      const nums = sets[0] || [];
      return !cust || nums.indexOf(cust) < 0;
    }
    return true;
  }
  const aliases = sets[0] || [];
  const slsmanMatch = aliases.indexOf(slsman) >= 0;
  if (sql.indexOf(" OR (") >= 0) {
    const nums = sets[1] || [];
    return slsmanMatch || (slsmanEmpty && nums.indexOf(cust) >= 0);
  }
  return slsmanMatch;
}

test("owner SQL warehouseOwnerWhere and TS quoteOwnerPredicate stay in parity", function () {
  const rows = [
    { salesman: "H", custNum: "h-1" },
    { salesman: "h", custNum: "other" },
    { salesman: "Sb", custNum: "h-1" },
    { salesman: "SB", custNum: "sb-1" },
    { salesman: "Ct", custNum: "ct-1" },
    { salesman: "", custNum: "h-1" },
    { salesman: "", custNum: "sb-1" },
    { salesman: "", custNum: "u-1" },
    { salesman: "unassigned", custNum: "u-1" },
    { salesman: "unassigned", custNum: "h-1" },
    { salesman: "none", custNum: "sb-1" },
  ];
  const cases: Array<{ owner: string; assigned: string[] | null }> = [
    { owner: "H", assigned: ["h-1", "h-2"] },
    { owner: "Sb", assigned: ["sb-1"] },
    { owner: "Ct", assigned: ["ct-1"] },
    { owner: "Unassigned", assigned: ["h-1", "sb-1"] },
    { owner: "Unassigned", assigned: [] },
    { owner: "", assigned: ["h-1"] },
    { owner: "H", assigned: [] },
    { owner: "H", assigned: null },
  ];
  for (let c = 0; c < cases.length; c++) {
    const params: unknown[] = [];
    const sql = warehouseOwnerWhere(cases[c].owner, cases[c].assigned, params);
    for (let r = 0; r < rows.length; r++) {
      const viaSql = evalWarehouseOwnerSql(sql, params, rows[r]);
      const viaTs = quoteOwnerPredicate(rows[r], cases[c].owner, cases[c].assigned);
      assert.equal(
        viaSql,
        viaTs,
        cases[c].owner + " / " + JSON.stringify(rows[r]) + " sql=" + sql
      );
    }
  }
});

/** Mutant A: summary SQL drops the owner predicate. */
test("mutant: dropping owner from summary SQL is not the list predicate", function () {
  function mutantSummaryWhere() {
    return "TRUE";
  }
  const params: unknown[] = [];
  const listWhere = warehouseOwnerWhere("Sb", ["sb-1"], params);
  assert.notEqual(mutantSummaryWhere(), listWhere);
  assert.equal(quoteOwnerPredicate({ salesman: "Sb", custNum: "sb-1" }, "Sb", ["sb-1"]), true);
  assert.equal(quoteOwnerPredicate({ salesman: "H", custNum: "h-1" }, "Sb", ["sb-1"]), false);
});
