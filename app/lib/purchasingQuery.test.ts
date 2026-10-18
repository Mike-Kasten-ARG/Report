import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  applyPurchasingOrderedScope,
  parsePurchasingQuery,
  purchasingKpiBounds,
  purchasingKpiWindow,
  purchasingOrderedScope,
  purchasingPeriodBounds,
  summarizePurchasingRows,
} from "./purchasingQuery";

const NOW = new Date("2026-10-18T16:00:00Z");

const FIXTURES = [
  { poNum: "P-2024", poDate: "2024-03-12", totalValue: 100000, status: "C", branch: "10", vendor: "Acme", buyer: "Pat", companyTag: "yb" },
  { poNum: "P-2025", poDate: "2025-10-15", totalValue: 200000, status: "O", branch: "10", vendor: "Acme", buyer: "Pat", companyTag: "yb" },
  { poNum: "P-SEP", poDate: "2026-09-30", totalValue: 300000, status: "O", branch: "10", vendor: "Acme", buyer: "Pat", companyTag: "yb" },
  { poNum: "P-OCT-1", poDate: "2026-10-01", totalValue: 400000, status: "C", branch: "10", vendor: "Acme", buyer: "Pat", companyTag: "yb" },
  { poNum: "P-OCT-2", poDate: "2026-10-18", totalValue: 500000, status: "O", branch: "10", vendor: "Acme", buyer: "Pat", companyTag: "yb" },
  { poNum: "P-NOV", poDate: "2026-11-01", totalValue: 600000, status: "O", branch: "10", vendor: "Acme", buyer: "Pat", companyTag: "yb" },
  { poNum: "P-OTHER-BR", poDate: "2026-10-05", totalValue: 700000, status: "O", branch: "20", vendor: "Acme", buyer: "Pat", companyTag: "yb" },
  { poNum: "P-OTHER-BUY", poDate: "2026-10-06", totalValue: 800000, status: "O", branch: "10", vendor: "Acme", buyer: "Kim", companyTag: "yb" },
];

function req(qs = "") {
  return new Request("http://local.test/api/purchasing/overview" + (qs ? "?" + qs : ""));
}

test("default purchasing KPI window is America/New_York MTD, not all history", function () {
  const w = purchasingKpiWindow(null, null, NOW);
  assert.equal(w.kpiLabel, "MTD");
  assert.equal(w.ytdStart, "2026-10-01");
  assert.equal(w.ytdEnd, "2026-10-18");
});

test("sidebar month uses that month-to-date; year-only is YTD", function () {
  const mtd = purchasingKpiWindow(2026, 9, NOW);
  assert.equal(mtd.kpiLabel, "MTD");
  assert.equal(mtd.ytdStart, "2026-09-01");
  assert.equal(mtd.ytdEnd, "2026-09-30");

  const ytd = purchasingKpiWindow(2026, null, NOW);
  assert.equal(ytd.kpiLabel, "YTD");
  assert.equal(ytd.ytdStart, "2026-01-01");
  assert.equal(ytd.ytdEnd, "2026-10-18");
});

test("parsePurchasingQuery without year uses the same MTD bounds as the card", function () {
  const q = parsePurchasingQuery(req(), null, NOW);
  const bounds = purchasingKpiBounds(q, NOW);
  const scope = purchasingOrderedScope(q, NOW);
  assert.equal(q.kpiLabel, "MTD");
  assert.equal(q.kpiStart, "2026-10-01");
  assert.equal(q.kpiEnd, "2026-10-18");
  assert.equal(bounds.start, q.kpiStart);
  assert.equal(bounds.end, q.kpiEnd);
  assert.equal(scope.start, q.kpiStart);
  assert.equal(scope.end, q.kpiEnd);
  assert.equal(scope.dateField, "poDate");
  assert.equal(scope.openOnly, false);
});

test("card total equals drill-through sum; out-of-period POs are excluded", function () {
  const q = parsePurchasingQuery(req("branch=10&vendor=Acme&buyer=Pat"), null, NOW);
  const scope = purchasingOrderedScope(q, NOW);
  const rows = applyPurchasingOrderedScope(FIXTURES, scope);
  const poNums = rows.map(function (row) {
    return row.poNum;
  });
  assert.deepEqual(poNums, ["P-OCT-1", "P-OCT-2"]);
  assert.equal(poNums.indexOf("P-2024") >= 0, false);
  assert.equal(poNums.indexOf("P-2025") >= 0, false);
  assert.equal(poNums.indexOf("P-SEP") >= 0, false);
  assert.equal(poNums.indexOf("P-NOV") >= 0, false);
  const cardTotal = rows.reduce(function (sum, row) {
    return sum + Number(row.totalValue);
  }, 0);
  const drill = summarizePurchasingRows(rows, "totalValue");
  assert.equal(cardTotal, 900000);
  assert.equal(drill.total, cardTotal);
  assert.equal(drill.lineCount, 2);
  assert.equal(drill.poCount, 2);
});

test("ordered scope does not drop closed POs in the KPI window", function () {
  const scope = purchasingOrderedScope({ kpiStart: "2026-10-01", kpiEnd: "2026-10-18", kpiLabel: "MTD" }, NOW);
  const rows = applyPurchasingOrderedScope(FIXTURES, scope);
  assert.equal(
    rows.some(function (row) {
      return row.poNum === "P-OCT-1" && row.status === "C";
    }),
    true
  );
});

test("YTD period and MTD period stay on the same helper", function () {
  const q = parsePurchasingQuery(req("year=2026"), null, NOW);
  const ytd = purchasingPeriodBounds(q, "ytd", NOW);
  const mtd = purchasingPeriodBounds(q, "mtd", NOW);
  assert.equal(ytd.start, "2026-01-01");
  assert.equal(ytd.end, "2026-10-18");
  assert.equal(mtd.start, "2026-10-01");
  assert.equal(mtd.end, "2026-10-18");
  const ytdRows = applyPurchasingOrderedScope(FIXTURES, {
    start: ytd.start,
    end: ytd.end,
    branch: "10",
    vendor: "Acme",
    buyer: "Pat",
    companyTag: "yb",
  });
  assert.deepEqual(
    ytdRows.map(function (row) {
      return row.poNum;
    }),
    ["P-SEP", "P-OCT-1", "P-OCT-2"]
  );
});

test("purchasing header summary is Total $ / lines / POs over the full filtered set", function () {
  const page = FIXTURES.slice(0, 1);
  const full = applyPurchasingOrderedScope(FIXTURES, {
    start: "2026-10-01",
    end: "2026-10-18",
    branch: "10",
    vendor: "Acme",
    buyer: "Pat",
    companyTag: "yb",
  });
  const header = summarizePurchasingRows(full, "totalValue");
  assert.equal(header.total, 900000);
  assert.equal(header.lineCount, 2);
  assert.equal(header.poCount, 2);
  assert.notEqual(header.total, summarizePurchasingRows(page, "totalValue").total);
  assert.equal(Object.prototype.hasOwnProperty.call(header, "gp"), false);
});

test("card and drill-through both call purchasingOrderedScope / loadOrderedPos", function () {
  const root = process.cwd();
  const overview = readFileSync(join(root, "app/lib/purchasingLib.ts"), "utf8");
  const drill = readFileSync(join(root, "app/lib/loadPurchasingDrilldown.ts"), "utf8");
  const query = readFileSync(join(root, "app/lib/purchasingQuery.ts"), "utf8");
  assert.match(query, /export function purchasingOrderedScope/);
  assert.match(overview, /purchasingOrderedScope\(q\)/);
  assert.match(overview, /export async function loadOrderedPos/);
  assert.match(drill, /metric === ["']poOrderedYtd["'][\s\S]{0,120}loadOrderedPos\(q\)/);
  assert.match(drill, /dash:\s*["']purchasing["']/);
  assert.match(drill, /hideGp:\s*true/);
});
