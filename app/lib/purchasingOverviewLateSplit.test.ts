import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { lateInboundMetric } from "./executiveExceptions";
import {
  AGED_OPEN_DAYS,
  agedMissingDuePredicateSql,
  classifyLateOpenRow,
  lateOpenPredicateSql,
  lateOpenSplitSelectSql,
  summarizeLateOpenSplit,
} from "./purchasingQuery";
import { QUOTE_DASHBOARD_TODAY_SQL } from "./quoteDashboardStatus";
import { nyCalendarIso } from "./years";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

const AS_OF = "2026-11-10";
/** NY today - 14 on 2026-11-10. Exactly 14 days old. */
const DAY_14 = "2026-10-27";
/** 13 days old — still inside the window, not 14+. */
const DAY_13 = "2026-10-28";

const MIXED_FIXTURE = [
  { poNum: "P-PAST", dueDate: "2026-10-01", poDate: "2026-09-01", openValue: 25000 },
  { poNum: "P-PAST-YDAY", dueDate: "2026-11-09", poDate: "2026-10-01", openValue: 1000 },
  { poNum: "P-AGED", dueDate: null, poDate: "2026-09-01", openValue: 2000000 },
  { poNum: "P-AGED-EDGE", dueDate: null, poDate: "2026-10-26", openValue: 1780000 },
  { poNum: "P-DUE-TODAY", dueDate: "2026-11-10", poDate: "2026-09-01", openValue: 5000 },
  { poNum: "P-FUTURE", dueDate: "2026-12-01", poDate: "2026-09-01", openValue: 9000 },
  { poNum: "P-RECENT-NODATE", dueDate: null, poDate: DAY_13, openValue: 8000 },
  { poNum: "P-ZERO", dueDate: "2026-10-01", poDate: "2026-09-01", openValue: 0 },
];

test("fixture splits past-promise POs from aged 14+ days with no promise date", function () {
  assert.equal(classifyLateOpenRow(MIXED_FIXTURE[0], AS_OF, AGED_OPEN_DAYS), "past_promise");
  assert.equal(classifyLateOpenRow(MIXED_FIXTURE[2], AS_OF, AGED_OPEN_DAYS), "aged_no_due");
  assert.equal(classifyLateOpenRow(MIXED_FIXTURE[4], AS_OF, AGED_OPEN_DAYS), null);
  assert.equal(classifyLateOpenRow(MIXED_FIXTURE[6], AS_OF, AGED_OPEN_DAYS), null);
  assert.equal(classifyLateOpenRow(MIXED_FIXTURE[7], AS_OF, AGED_OPEN_DAYS), null);

  const split = summarizeLateOpenSplit(MIXED_FIXTURE, AS_OF, AGED_OPEN_DAYS);
  assert.equal(split.pastPromisePos, 2);
  assert.equal(split.agedNoDuePos, 2);
  assert.equal(split.overdueOpenPos, 4);
  assert.equal(split.overdueOpenPos, split.pastPromisePos + split.agedNoDuePos);
  assert.equal(split.pastPromiseValue, 26000);
  assert.equal(split.agedNoDueValue, 3780000);
});

test("a PO aged exactly 14 days is in the no-promise bucket; 13 days is not", function () {
  const at14 = { poNum: "P-14", dueDate: null, poDate: DAY_14, openValue: 100 };
  const at13 = { poNum: "P-13", dueDate: null, poDate: DAY_13, openValue: 50 };
  assert.equal(classifyLateOpenRow(at14, AS_OF, AGED_OPEN_DAYS), "aged_no_due");
  assert.equal(classifyLateOpenRow(at13, AS_OF, AGED_OPEN_DAYS), null);
  const split = summarizeLateOpenSplit([at14, at13, MIXED_FIXTURE[0]], AS_OF, AGED_OPEN_DAYS);
  assert.equal(split.pastPromisePos, 1);
  assert.equal(split.agedNoDuePos, 1);
  assert.equal(split.overdueOpenPos, 2);
});

test("late open today stays America/New_York after 7 PM ET", function () {
  const clock = new Date("2026-11-10T23:30:00-05:00");
  assert.equal(nyCalendarIso(clock), "2026-11-10");
  assert.equal(clock.toISOString().slice(0, 10), "2026-11-11");

  const at14 = { poNum: "P-14", dueDate: null, poDate: DAY_14, openValue: 100 };
  const at13 = { poNum: "P-13", dueDate: null, poDate: DAY_13, openValue: 50 };
  const dueToday = { poNum: "P-DUE-TODAY", dueDate: "2026-11-10", poDate: "2026-09-01", openValue: 5000 };
  const past = MIXED_FIXTURE[0];

  assert.equal(classifyLateOpenRow(at14, clock, AGED_OPEN_DAYS), "aged_no_due");
  assert.equal(classifyLateOpenRow(at13, clock, AGED_OPEN_DAYS), null);
  assert.equal(classifyLateOpenRow(dueToday, clock, AGED_OPEN_DAYS), null);
  assert.equal(classifyLateOpenRow(past, clock, AGED_OPEN_DAYS), "past_promise");

  const split = summarizeLateOpenSplit([at14, at13, dueToday, past], clock, AGED_OPEN_DAYS);
  assert.equal(split.pastPromisePos, 1);
  assert.equal(split.agedNoDuePos, 1);
  assert.equal(split.overdueOpenPos, 2);
  assert.equal(split.overdueOpenPos, split.pastPromisePos + split.agedNoDuePos);
});

test("issue 518 population is aged-no-date dollars, not a past-promise miss", function () {
  const rows = [];
  for (let i = 0; i < 367; i++) {
    rows.push({ poNum: "P" + i, dueDate: null, poDate: "2026-09-01", openValue: 3780000 / 367 });
  }
  const split = summarizeLateOpenSplit(rows, AS_OF, AGED_OPEN_DAYS);
  assert.equal(split.pastPromisePos, 0);
  assert.equal(split.agedNoDuePos, 367);
  assert.equal(Math.round(split.agedNoDueValue), 3780000);
  const metric = lateInboundMetric(split);
  assert.equal(metric.indexOf("past promise") < 0, true);
  assert.equal(metric.indexOf("367 open POs aged 14+ days with no promise date") >= 0, true);
});

test("Overview, Late Inbound, and Morning Brief share the late split query", function () {
  const aged = agedMissingDuePredicateSql("COALESCE(req, est)", "po_date", 14);
  const outer = lateOpenPredicateSql("COALESCE(req, est)", "po_date", 14);
  const sql = lateOpenSplitSelectSql("COALESCE(req, est)", "po_date", 14, "open_amt");
  const today = QUOTE_DASHBOARD_TODAY_SQL;
  const past = "(COALESCE(req, est)) < " + today;
  assert.equal(aged, "((COALESCE(req, est)) IS NULL AND po_date <= (" + today + " - 14))");
  assert.equal(outer.indexOf(aged) >= 0, true);
  assert.equal(sql.indexOf("COUNT(*) FILTER (WHERE " + aged + ")") >= 0, true);
  assert.equal(sql.indexOf("COUNT(*) FILTER (WHERE " + past + ")") >= 0, true);
  assert.equal(sql.indexOf("SUM(open_amt) FILTER (WHERE " + past + ")") >= 0, true);
  assert.equal(sql.indexOf("CURRENT_DATE"), -1);
  assert.equal(outer.indexOf("CURRENT_DATE"), -1);

  const lib = read("app/lib/purchasingLib.ts");
  const overviewFn = lib.indexOf("export async function loadPurchasingOverview");
  const lateFn = lib.indexOf("export async function loadLateInbound");
  const overviewChunk = lib.slice(overviewFn, lateFn);
  const lateChunk = lib.slice(lateFn);
  assert.equal(overviewChunk.indexOf("lateOpenSplitSelectSql(") >= 0, true);
  assert.equal(lateChunk.indexOf("lateOpenSplitSelectSql(") >= 0, true);
  assert.equal(overviewChunk.indexOf("FROM public.nte_po_h h WHERE") >= 0, true);
  assert.equal(lateChunk.indexOf("FROM public.nte_po_h h WHERE") >= 0, true);
  assert.equal(overviewChunk.indexOf("Past request / est date"), -1);
  assert.equal(lateChunk.indexOf("headerSelectList(") >= 0, true);
  assert.equal(lib.indexOf("GREATEST(0, CURRENT_DATE"), -1);
  assert.equal(lib.indexOf('GREATEST(0, " + QUOTE_DASHBOARD_TODAY_SQL + " - ') >= 0, true);
  assert.equal(lib.indexOf(' >= (" + QUOTE_DASHBOARD_TODAY_SQL + " - ') >= 0, true);
  assert.equal(overviewChunk.indexOf("CURRENT_DATE"), -1);
  assert.equal(lateChunk.indexOf("CURRENT_DATE"), -1);

  const brief = read("app/lib/executiveExceptions.ts");
  assert.equal(brief.indexOf("open POs past promise") >= 0, true);
  assert.equal(brief.indexOf("open POs aged 14+ days with no promise date") >= 0, true);
});

test("Purchasing Overview shows the two late counts instead of one Overdue KPI", function () {
  const page = read("app/purchasing-dash/overview/page.tsx");
  assert.equal(page.indexOf("Overdue open POs"), -1);
  assert.equal(page.indexOf("Past request / est date"), -1);
  assert.equal(page.indexOf("text-orange-400"), -1);
  assert.equal(page.indexOf('title="Past promise"') >= 0, true);
  assert.equal(page.indexOf('title="No promise date"') >= 0, true);
  assert.equal(page.indexOf("kpis.pastPromisePos") >= 0, true);
  assert.equal(page.indexOf("kpis.agedNoDuePos") >= 0, true);
  assert.equal(page.indexOf("kpis.pastPromiseValue") >= 0, true);
  assert.equal(page.indexOf("kpis.agedNoDueValue") >= 0, true);
  assert.equal(page.indexOf("Chase a missed delivery") >= 0, true);
  assert.equal(page.indexOf("get a date") >= 0, true);
  assert.equal(page.indexOf("text-alert-critical text-xl sm:text-2xl") >= 0, true);
  assert.equal(page.indexOf("grid-cols-2") >= 0, true);
  assert.equal(page.indexOf("lg:grid-cols-4") >= 0, true);
  assert.equal(page.indexOf("xl:grid-cols-7"), -1);
  assert.equal(page.indexOf("fitValue") >= 0, true);
  assert.equal(page.indexOf('metric: "poLateInbound"') >= 0, true);
  assert.equal(page.indexOf("late=past_promise"), -1);
  assert.equal(page.indexOf("late=aged_no_date"), -1);
  assert.equal(page.indexOf("Aged 14+ days") >= 0, true);
});
