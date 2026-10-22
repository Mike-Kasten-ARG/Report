import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { currentMonthKey, monthKeyFromParts, monthLabel, parseMonthKey, shouldAutoCapture } from "./clock";
import { formatDelta, formatMomValue, momDelta } from "./format";
import { freezeSectionKpis } from "./freeze";
import { buildMomPreviewSvg } from "./preview";
import { dashboardPayload } from "./payload";
import { tabIdForMomSection } from "./types";
import type { MomSnapshotRow } from "./types";

const ROOT = process.cwd();

function readSrc(rel: string) {
  return readFileSync(join(ROOT, rel), "utf8");
}

test("month key parse and labels", function () {
  assert.equal(monthKeyFromParts(2026, 4), "2026-04");
  assert.deepEqual(parseMonthKey("2026-09"), { year: 2026, month: 9 });
  assert.equal(parseMonthKey("2026-13"), null);
  assert.equal(monthLabel("2026-04"), "April 2026");
});

test("auto-capture is the 1st and 2nd in America/New_York", function () {
  assert.equal(shouldAutoCapture(new Date("2026-04-01T16:00:00.000Z")), true);
  assert.equal(shouldAutoCapture(new Date("2026-04-02T16:00:00.000Z")), true);
  assert.equal(shouldAutoCapture(new Date("2026-04-03T16:00:00.000Z")), false);
  assert.equal(currentMonthKey(new Date("2026-04-01T16:00:00.000Z")), "2026-04");
});

test("AR freeze reuses open/paid KPI fields", function () {
  const frozen = freezeSectionKpis("ar", {
    open: {
      kpis: { balance: 120000, invoices: 40, discount: 800, overdueInvoices: 9, overdueAmt: 22000, overduePct: 18.3 },
      overdue: [{ name: "Acme", total: 9000 }],
    },
    paid: { kpis: { invoices: 80, paid: 210000, onTimePct: 91.5, discount: 1200, dpo: 32 } },
  });
  const keys = frozen.cards.map(function (row) {
    return row.key;
  });
  assert.ok(keys.indexOf("openBalance") >= 0);
  assert.ok(keys.indexOf("onTimePct") >= 0);
  assert.equal(frozen.highlights[0].name, "Acme");
  assert.equal(frozen.cards.filter(function (row) { return row.key === "openBalance"; })[0].value, 120000);
});

test("inventory freeze keeps as-of and shorts KPIs", function () {
  const frozen = freezeSectionKpis("inventory", {
    overview: { asOf: "2026-04-01", kpis: { totalValue: 4e6, productCount: 900, totalOnHand: 12000 } },
    value: { kpis: { avgWeeklyDemand: 40, peakWeeklyDemand: 90 } },
    lacking: {
      kpis: { atRiskSkus: 17, shortValue: 54000, shortQty: 300, aItemWeeksCover: 1.4 },
      vendorShort: [{ label: "Vendor A", value: 12000 }],
    },
  });
  assert.equal(frozen.asOf, "2026-04-01");
  assert.equal(frozen.cards.filter(function (row) { return row.key === "shortValue"; })[0].value, 54000);
  assert.equal(frozen.highlights[0].name, "Vendor A");
});

test("preview SVG escapes tenant names and includes KPI values", function () {
  const frozen = freezeSectionKpis("ap", {
    open: { kpis: { balance: 50000, invoices: 12, discount: 100, overdueInvoices: 2, overdueAmt: 4000, overduePct: 8 } },
    paid: { kpis: { payments: 20, paid: 80000, discount: 50, dso: 28 } },
  });
  const svg = buildMomPreviewSvg({
    section: "ap",
    monthKey: "2026-04",
    tenantName: "Acme <Corp>",
    kpis: frozen,
    captureKind: "backfill",
  });
  assert.ok(svg.indexOf("<svg") === 0);
  assert.ok(svg.indexOf("Acme &lt;Corp&gt;") >= 0);
  assert.ok(svg.indexOf("April 2026") >= 0);
  assert.ok(svg.indexOf("image/svg") < 0);
});

test("tab permissions map AR/AP together and inventory separately", function () {
  assert.equal(tabIdForMomSection("ar"), "ar-ap-dash");
  assert.equal(tabIdForMomSection("ap"), "ar-ap-dash");
  assert.equal(tabIdForMomSection("inventory"), "inventory-dash");
});

test("dashboard payload exposes current month backfill when day-1 was missed", function () {
  const now = new Date("2026-04-15T16:00:00.000Z");
  const prior: MomSnapshotRow = {
    id: "1",
    tenantId: "t",
    section: "ar",
    monthKey: "2026-03",
    capturedAt: "2026-03-01T11:00:00.000Z",
    captureKind: "auto",
    asOf: null,
    kpis: { version: 1, asOf: null, cards: [{ key: "openBalance", label: "Balance due", value: 100, format: "money", group: "Open AR" }], highlights: [] },
    hasPreview: true,
  };
  const payload = dashboardPayload({
    section: "ar",
    snapshots: [prior],
    selectedMonth: "",
    now: now,
  });
  assert.equal(payload.currentMonthKey, "2026-04");
  assert.equal(payload.canBackfill, true);
  assert.equal(payload.selected, null);
  assert.equal(payload.trend[0].points.length, 1);
});

test("MoM delta formatting", function () {
  assert.deepEqual(momDelta(110, 100), { abs: 10, pct: 10 });
  assert.equal(formatMomValue(12500, "money"), "$13K");
  assert.ok(String(formatDelta(110, 100, "count")).indexOf("+10") === 0);
});

test("MoM GET snapshots apply the same salesman lock as AR Open", function () {
  const route = readSrc("app/api/mom/snapshots/route.ts");
  const get = route.slice(0, route.indexOf("export async function POST"));
  const post = route.slice(route.indexOf("export async function POST"));
  const scope = readSrc("app/lib/mom/scope.ts");
  assert.match(get, /applyMomReadScope/);
  assert.match(get, /readTenantId/);
  assert.match(scope, /querySalesmanScope/);
  assert.match(scope, /salesmanScopeForMomRead/);
  assert.match(scope, /readTenantId \|\| tenant\.tenantId/);
  assert.match(scope, /momScopeIsSalesmanRestricted/);
  assert.match(post, /salesmanScopeIsForced/);
  assert.match(post, /salesmanScopeForMomRead\(tenant, read\.id\)/);
  assert.match(post, /pickOneTenantResponseBody/);
  assert.match(post, /MOM_CAPTURE_FORBIDDEN/);
  assert.match(post, /status: 403/);
  assert.match(post, /dashboardPayload\(/);
});

test("MoM preview GET does not return stored company SVG to restricted reps", function () {
  const preview = readSrc("app/api/mom/snapshots/preview/route.ts");
  assert.match(preview, /momPreviewForRestrictedRead/);
  assert.match(preview, /MOM_LOCKED_REASON|Not available for your access level/);
  assert.match(preview, /tenantUiLabel/);
});
