import test from "node:test";
import assert from "node:assert/strict";
import { freezeArKpis, freezeApKpis } from "./mom/freeze";
import { mergeFrozenKpis, mergeMomSnapshotsForDashboard, presentMomDashboard } from "./momMerge";
import type { MomSnapshotRow } from "./mom/types";

function arSlice(tag: string, open: { balance: number; overdueAmt: number; overduePct: number }, paid: { invoices: number; paid: number; onTimePct: number; dpo: number }) {
  return {
    tag: tag,
    kpis: freezeArKpis(
      { kpis: { balance: open.balance, invoices: 1, discount: 0, overdueInvoices: 1, overdueAmt: open.overdueAmt, overduePct: open.overduePct }, overdue: [{ name: tag + "-cust", total: open.overdueAmt }] },
      { kpis: { invoices: paid.invoices, paid: paid.paid, onTimePct: paid.onTimePct, discount: 0, dpo: paid.dpo } }
    ),
  };
}

test("combined AR MoM sums signed money and recomputes ratios after the merge (N1)", function () {
  const cpg = arSlice("cpg", { balance: 100, overdueAmt: 40, overduePct: 40 }, { invoices: 10, paid: 200, onTimePct: 80, dpo: 4 });
  const bf = arSlice("bf", { balance: 50, overdueAmt: -10, overduePct: 20 }, { invoices: 5, paid: 50, onTimePct: 100, dpo: 10 });
  const merged = mergeFrozenKpis([cpg, bf]);
  const byKey: Record<string, number | null> = {};
  for (let i = 0; i < merged.cards.length; i++) byKey[merged.cards[i].key] = merged.cards[i].value;
  assert.equal(byKey.openBalance, 150);
  assert.equal(byKey.overdueAmt, 30);
  assert.equal(byKey.overduePct, 20);
  assert.equal(byKey.paidInvoices, 15);
  assert.equal(byKey.paidAmt, 250);
  assert.equal(byKey.onTimePct, 80 + 20 / 3);
  assert.equal(byKey.dpo, (4 * 10 + 10 * 5) / 15);
  assert.equal(merged.highlights[0].tenant, "cpg");
  assert.equal(merged.highlights.some(function (row) { return row.tenant === "bf"; }), true);
});

test("combined AP MoM = sum of singles for additive cards", function () {
  const cpg = {
    tag: "cpg",
    kpis: freezeApKpis(
      { kpis: { balance: 80, invoices: 4, discount: 2, overdueInvoices: 1, overdueAmt: 20, overduePct: 25 } },
      { kpis: { payments: 3, paid: 30, discount: 1, dso: 12 } }
    ),
  };
  const bf = {
    tag: "bf",
    kpis: freezeApKpis(
      { kpis: { balance: 20, invoices: 1, discount: 0, overdueInvoices: 0, overdueAmt: 0, overduePct: 0 } },
      { kpis: { payments: 1, paid: 10, discount: 0, dso: 6 } }
    ),
  };
  const merged = mergeFrozenKpis([cpg, bf]);
  const byKey: Record<string, number | null> = {};
  for (let i = 0; i < merged.cards.length; i++) byKey[merged.cards[i].key] = merged.cards[i].value;
  assert.equal(byKey.openBalance, 100);
  assert.equal(byKey.paidAmt, 40);
  assert.equal(byKey.overduePct, 20);
  assert.equal(byKey.dso, (12 * 3 + 6 * 1) / 4);
});

test("mergeMomSnapshotsForDashboard is per month and presentMomDashboard is additive only when combined", function () {
  function snap(tenantId: string, monthKey: string, balance: number): MomSnapshotRow {
    return {
      id: tenantId + monthKey,
      tenantId: tenantId,
      section: "ar",
      monthKey: monthKey,
      capturedAt: "2026-04-01T00:00:00.000Z",
      captureKind: "auto",
      asOf: null,
      hasPreview: false,
      kpis: freezeArKpis(
        { kpis: { balance: balance, invoices: 1, discount: 0, overdueInvoices: 0, overdueAmt: 0, overduePct: 0 } },
        { kpis: { invoices: 1, paid: 0, onTimePct: 0, discount: 0, dpo: 0 } }
      ),
    };
  }
  const merged = mergeMomSnapshotsForDashboard(
    [
      { tag: "cpg", tenantId: "cpg-id", snapshots: [snap("cpg-id", "2026-03", 100), snap("cpg-id", "2026-04", 40)] },
      { tag: "bf", tenantId: "bf-id", snapshots: [snap("bf-id", "2026-04", 10)] },
    ],
    "ar"
  );
  const apr = merged.snapshots.find(function (row) {
    return row.monthKey === "2026-04";
  });
  const mar = merged.snapshots.find(function (row) {
    return row.monthKey === "2026-03";
  });
  const aprBal = apr && apr.kpis.cards.find(function (row) { return row.key === "openBalance"; });
  const marBal = mar && mar.kpis.cards.find(function (row) { return row.key === "openBalance"; });
  assert.equal(aprBal && aprBal.value, 50);
  assert.equal(marBal && marBal.value, 100);
  assert.deepEqual(merged.missingByMonth["2026-03"], ["bf"]);
  const presented = presentMomDashboard("ar", merged.snapshots, "2026-04", true, merged.missingByMonth["2026-04"]);
  assert.equal(presented.combined, true);
  assert.equal(presented.canBackfill, false);
  const single = presentMomDashboard("ar", [snap("cpg-id", "2026-04", 40)], "2026-04", false);
  assert.equal((single as { combined?: boolean }).combined, undefined);
  assert.equal(single.selected && single.selected.tenantId, "cpg-id");
});
