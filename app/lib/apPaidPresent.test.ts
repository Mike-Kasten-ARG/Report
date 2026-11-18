import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { freezeApKpis } from "./mom/freeze";
import { DRILLDOWN_METRICS } from "./drilldown";
import {
  AP_DAYS_TO_PAY_LABEL,
  formatPercentAxisTick,
  naiveStackedShares,
  paidOnTimeTimeline,
  stackedOnTimeShares,
} from "./apPaidPresent";

const ROOT = process.cwd();

function read(rel: string) {
  return readFileSync(join(ROOT, rel), "utf8");
}

/** CPG 2024-10 from nte_accounting_payments_ap (read-only, tenant cpg, not yb). */
const CPG_2024_10 = { late: 148, onTime: 538, total: 686 };

test("CPG 2024-10 naive stack is the 100.00000000000001% axis leak", function () {
  const naive = naiveStackedShares(CPG_2024_10);
  assert.equal(naive.late + naive.onTime, 100.00000000000001);
  assert.equal(String(naive.late + naive.onTime) + "%", "100.00000000000001%");
  assert.equal(formatPercentAxisTick(naive.late + naive.onTime), "100%");
  const shares = stackedOnTimeShares(CPG_2024_10);
  assert.equal(shares.onTime, 78.4);
  assert.equal(shares.late, 21.6);
  assert.equal(shares.late + shares.onTime, 100);
  const timeline = paidOnTimeTimeline({ "2024-10": CPG_2024_10 });
  assert.deepEqual(timeline, [{ month: "2024-10", late: 21.6, onTime: 78.4 }]);
});

test("percent axis tick never stringifies IEEE leftovers", function () {
  assert.equal(formatPercentAxisTick(100.00000000000001), "100%");
  assert.equal(formatPercentAxisTick(99.99999999999999), "100%");
  assert.equal(formatPercentAxisTick(0), "0%");
  assert.equal(formatPercentAxisTick(25), "25%");
  assert.equal(formatPercentAxisTick(null), "0%");
});

test("AP Payments KPI is Average days to pay, not DSO", function () {
  assert.equal(AP_DAYS_TO_PAY_LABEL, "Average days to pay");
  assert.equal(DRILLDOWN_METRICS.apDso, AP_DAYS_TO_PAY_LABEL);
  const frozen = freezeApKpis(
    { kpis: { balance: 1, invoices: 1, discount: 0, overdueInvoices: 0, overdueAmt: 0, overduePct: 0 } },
    { kpis: { payments: 4, paid: 40, discount: 0, dso: 23.15728 } }
  );
  const dso = frozen.cards.filter(function (row) {
    return row.key === "dso";
  })[0];
  assert.equal(dso.label, AP_DAYS_TO_PAY_LABEL);
  assert.equal(dso.value, 23.15728);

  const page = read("app/ar-ap-dash/ap-payments/page.tsx");
  const paid = read("app/api/ap/paid/route.ts");
  const help = read("app/lib/help/bi/arApDash.ts");
  assert.match(page, /AP_DAYS_TO_PAY_LABEL/);
  assert.doesNotMatch(page, /title="DSO"/);
  assert.match(page, /formatPercentAxisTick/);
  assert.doesNotMatch(page, /tickFormatter=\{\(v\) => v \+ "%"/);
  assert.match(paid, /paidOnTimeTimeline/);
  assert.doesNotMatch(paid, /\(monthMap\[month\]\.late \/ monthMap\[month\]\.total\) \* 100/);
  assert.match(help, /Average days to pay/);
  assert.doesNotMatch(help, /Discount \$, DSO/);
});
