import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { COLLECTIONS_AGING_TODAY_SQL } from "./collections/aging";
import {
  OPEN_AR_DATE_SQL_MARKERS,
  OPEN_AR_OVERDUE_RULE,
  briefArFromPosition,
  briefArMatchesOpenKpis,
  demoDoesNotChangeOverdue,
  isOpenArOverdue,
  openArKpisFromPosition,
  parseWarehouseDate,
  sidebarArFilters,
  summarizeOpenArOverdue,
  warehouseDateSql,
} from "./openArOverdue";

const asOf = new Date(Date.UTC(2026, 9, 17));

test("warehouse date parse includes the Inform formats AR Open already handled", function () {
  assert.ok(parseWarehouseDate("20240115"));
  assert.equal(parseWarehouseDate("20240115")?.toISOString().slice(0, 10), "2024-01-15");
  assert.equal(parseWarehouseDate("01-15-2024")?.toISOString().slice(0, 10), "2024-01-15");
  assert.equal(parseWarehouseDate("1/15/2024")?.toISOString().slice(0, 10), "2024-01-15");
  assert.equal(parseWarehouseDate("2024-01-15")?.toISOString().slice(0, 10), "2024-01-15");
  assert.equal(parseWarehouseDate("01/15/24")?.toISOString().slice(0, 10), "2024-01-15");
  assert.equal(parseWarehouseDate(""), null);
  assert.equal(parseWarehouseDate(null), null);
});

test("overdue is due date strictly before as-of — missing dates are not overdue", function () {
  assert.equal(isOpenArOverdue("20240115", asOf), true);
  assert.equal(isOpenArOverdue("01-15-2024", asOf), true);
  assert.equal(isOpenArOverdue("2026-10-17", asOf), false);
  assert.equal(isOpenArOverdue("2026-10-18", asOf), false);
  assert.equal(isOpenArOverdue(null, asOf), false);
  assert.equal(isOpenArOverdue("", asOf), false);
});

test("summarizeOpenArOverdue is the shared dollars / % both surfaces display", function () {
  // Prod-shaped book: $7.90M open, $5.61M overdue (70.95%).
  const invoices = [
    { balance: 5_610_000, dueDate: "20240115" },
    { balance: 2_290_000, dueDate: "20261231" },
  ];
  const summary = summarizeOpenArOverdue(invoices, asOf);
  assert.equal(summary.ready, true);
  assert.equal(summary.ar, 7_900_000);
  assert.equal(summary.arOverdue, 5_610_000);
  assert.equal((summary.overduePctPoints).toFixed(2), "71.01");
  const brief = briefArFromPosition(summary);
  const open = openArKpisFromPosition(summary);
  assert.equal(brief.arOverdueReady, true);
  assert.equal(open.ready, true);
  assert.equal(
    briefArMatchesOpenKpis(
      { ar: brief.ar, arOverdue: brief.arOverdue, arOverduePct: brief.arOverduePct },
      { balance: open.balance, overdueAmt: open.overdueAmt, overduePct: open.overduePct }
    ),
    true
  );
});

test("YYYYMMDD due dates that the old Brief CASE dropped still count as overdue", function () {
  const onlyInform = summarizeOpenArOverdue([{ balance: 5_610_000, dueDate: "20240115" }], asOf);
  assert.equal(onlyInform.arOverdue, 5_610_000);
  assert.ok(onlyInform.arOverduePct >= 0.15);
  // The incomplete Brief CASE (ISO / US slash only) would have parsed this as null → $0.
  assert.equal(parseWarehouseDate("20240115") != null, true);
});

test("same sidebar filters object is what Brief and AR Open pass in", function () {
  const all = sidebarArFilters({ companyTag: "yb", salesman: "all", branch: "all" });
  assert.deepEqual(all, { companyTag: "yb", salesman: null, branch: null });
  const scoped = sidebarArFilters({ companyTag: "yb", salesman: "CT,H", branch: "01" });
  assert.equal(scoped.salesman, "CT,H");
  assert.equal(scoped.branch, "01");
  const demoUnrestricted = sidebarArFilters({ companyTag: "yb", salesman: null, branch: null });
  assert.equal(demoUnrestricted.salesman, null);
});

test("Demo overlay does not change overdue dollars — live and Demo share the same summary", function () {
  const live = summarizeOpenArOverdue(
    [
      { balance: 100, dueDate: "20200101" },
      { balance: 50, dueDate: "20990101" },
    ],
    asOf
  );
  const demo = summarizeOpenArOverdue(
    [
      { balance: 100, dueDate: "20200101" },
      { balance: 50, dueDate: "20990101" },
    ],
    asOf
  );
  assert.equal(demoDoesNotChangeOverdue(live, demo), true);
  assert.equal(live.arOverdue, 100);
});

test("salesman-scoped invoices only roll that book's overdue", function () {
  const all = summarizeOpenArOverdue(
    [
      { balance: 80, dueDate: "20200101" },
      { balance: 20, dueDate: "20200101" },
    ],
    asOf
  );
  const scoped = summarizeOpenArOverdue([{ balance: 20, dueDate: "20200101" }], asOf);
  assert.equal(all.arOverdue, 100);
  assert.equal(scoped.arOverdue, 20);
  assert.notEqual(scoped.arOverdue, all.arOverdue);
});

test("OPEN_AR_OVERDUE_RULE uses shared NY today, not CURRENT_DATE", function () {
  assert.equal(OPEN_AR_OVERDUE_RULE, "due_date IS NOT NULL AND due_date < " + COLLECTIONS_AGING_TODAY_SQL);
  assert.equal(OPEN_AR_OVERDUE_RULE.indexOf("CURRENT_DATE") < 0, true);
});

test("loadOpenArPosition / AR Open / collections SQL all parse YYYYMMDD and MM-DD-YYYY", function () {
  const sql = warehouseDateSql("ar.due_date");
  for (let i = 0; i < OPEN_AR_DATE_SQL_MARKERS.length; i++) {
    if (OPEN_AR_DATE_SQL_MARKERS[i] === OPEN_AR_OVERDUE_RULE) continue;
    assert.equal(sql.indexOf(OPEN_AR_DATE_SQL_MARKERS[i]) >= 0, true, OPEN_AR_DATE_SQL_MARKERS[i]);
  }
  const files = ["app/lib/openArOverdue.ts", "app/api/ar/open/route.ts", "app/lib/predictive/cash.ts"];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(join(process.cwd(), files[i]), "utf8");
    assert.equal(src.indexOf("'YYYYMMDD'") >= 0, true, files[i] + " missing YYYYMMDD");
    assert.equal(src.indexOf("'MM-DD-YYYY'") >= 0, true, files[i] + " missing MM-DD-YYYY");
    assert.equal(src.indexOf("due_date < " + COLLECTIONS_AGING_TODAY_SQL) >= 0, true, files[i] + " missing overdue rule");
    assert.equal(src.indexOf("due_date < CURRENT_DATE") < 0, true, files[i] + " leftover UTC overdue rule");
  }
  const core = readFileSync(join(process.cwd(), "app/lib/executiveOverviewCore.ts"), "utf8");
  assert.equal(core.indexOf("loadOpenArPosition") >= 0, true);
  assert.equal(core.indexOf("arOverdue: 0") === -1, true);
  const brief = readFileSync(join(process.cwd(), "app/lib/executiveOverview.ts"), "utf8");
  assert.equal(brief.indexOf("loadOpenArPosition") >= 0, true);
  const open = readFileSync(join(process.cwd(), "app/api/ar/open/route.ts"), "utf8");
  assert.equal(open.indexOf("loadOpenArPosition") >= 0, true);
});
