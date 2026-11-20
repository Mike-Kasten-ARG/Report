import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  AP_APPLIED_SQL,
  AP_CHECK_KEY_GROUP_BY,
  AP_CHECK_PAID_EXPR,
  apCheckRegisterPaidSql,
  apPaidAppliedTotal,
  apPaidCheckRegisterTotal,
  appliedAmount,
  presentApPaymentRows,
  type ApPaymentApplication,
} from "./apPaidAmounts";

const ROOT = process.cwd();

function read(rel: string) {
  return readFileSync(join(ROOT, rel), "utf8");
}

function goodLiteCheck(): ApPaymentApplication[] {
  return [
    {
      tenantTag: "cpg",
      checkNum: "033714",
      checkDate: "2024-06-01",
      vendorNum: "GOOD",
      bank: "1",
      invoiceNum: "072517",
      paymentAmount: 665,
      netAmt: null,
      invoiceAmount: 420,
      discAmt: 0,
    },
    {
      tenantTag: "cpg",
      checkNum: "033714",
      checkDate: "2024-06-01",
      vendorNum: "GOOD",
      bank: "1",
      invoiceNum: "072665",
      paymentAmount: 665,
      netAmt: null,
      invoiceAmount: 245,
      discAmt: 0,
    },
  ];
}

/** Live yb shape for issue #516: net_amt is the invoice application, payment_amount repeats. */
function goodLiteCheckYb(): ApPaymentApplication[] {
  return [
    {
      tenantTag: "yb",
      checkNum: "033714",
      checkDate: "2026-11-09",
      vendorNum: "01773",
      bank: "11400000",
      invoiceNum: "072517",
      paymentAmount: 665,
      netAmt: 420,
      invoiceAmount: 420,
      discAmt: 0,
    },
    {
      tenantTag: "yb",
      checkNum: "033714",
      checkDate: "2026-11-09",
      vendorNum: "01773",
      bank: "11400000",
      invoiceNum: "072665",
      paymentAmount: 665,
      netAmt: 245,
      invoiceAmount: 245,
      discAmt: 0,
    },
  ];
}

test("one check paying two invoices yields $665 total and $420/$245 rows", function () {
  const rows = goodLiteCheck();
  assert.equal(appliedAmount(rows[0]), 420);
  assert.equal(appliedAmount(rows[1]), 245);
  assert.equal(apPaidAppliedTotal(rows), 665);
  assert.equal(apPaidCheckRegisterTotal(rows), 665);
  const view = presentApPaymentRows(rows);
  assert.equal(view.length, 2);
  assert.equal(view[0].applied, 420);
  assert.equal(view[1].applied, 245);
  assert.equal(view[0].checkAmount, 665);
  assert.equal(view[1].checkAmount, null);
  const naiveSum = rows[0].paymentAmount! + rows[1].paymentAmount!;
  assert.equal(naiveSum, 1330);
});

test("yb GOOD LITE 033714 production shape: check counted once, invoices 420/245", function () {
  const rows = goodLiteCheckYb();
  assert.equal(appliedAmount(rows[0]), 420);
  assert.equal(appliedAmount(rows[1]), 245);
  assert.equal(apPaidAppliedTotal(rows), 665);
  assert.equal(apPaidCheckRegisterTotal(rows), 665);
  const view = presentApPaymentRows(rows);
  assert.equal(view[0].applied, 420);
  assert.equal(view[1].applied, 245);
  assert.equal(view[0].invoiceAmount, 420);
  assert.equal(view[1].invoiceAmount, 245);
  assert.equal(view[0].checkAmount, 665);
  assert.equal(view[1].checkAmount, null);
  assert.equal(rows[0].paymentAmount! + rows[1].paymentAmount!, 1330);
});

test("applied prefers net_amt when it is not a copy of the check header", function () {
  const row: ApPaymentApplication = {
    checkNum: "1",
    paymentAmount: 665,
    netAmt: 420,
    invoiceAmount: 420,
    discAmt: 0,
  };
  assert.equal(appliedAmount(row), 420);
});

test("applied subtracts discount from invoice when net_amt copies the check", function () {
  const row: ApPaymentApplication = {
    checkNum: "1",
    paymentAmount: 490,
    netAmt: 490,
    invoiceAmount: 500,
    discAmt: 10,
  };
  assert.equal(appliedAmount(row), 490);
  const copied: ApPaymentApplication = {
    checkNum: "1",
    paymentAmount: 490,
    netAmt: 490,
    invoiceAmount: 500,
    discAmt: 10,
  };
  assert.equal(appliedAmount(copied), 490);
  const headerOnNet: ApPaymentApplication = {
    checkNum: "1",
    paymentAmount: 665,
    netAmt: 665,
    invoiceAmount: 420,
    discAmt: 20,
  };
  assert.equal(appliedAmount(headerOnNet), 400);
});

test("check-register total does not collapse two checks that share an amount", function () {
  const rows: ApPaymentApplication[] = [
    {
      tenantTag: "cpg",
      checkNum: "100",
      checkDate: "2024-01-01",
      vendorNum: "A",
      bank: "1",
      invoiceNum: "1",
      paymentAmount: 100,
      netAmt: 100,
      invoiceAmount: 100,
      discAmt: 0,
    },
    {
      tenantTag: "cpg",
      checkNum: "200",
      checkDate: "2024-01-02",
      vendorNum: "B",
      bank: "1",
      invoiceNum: "2",
      paymentAmount: 100,
      netAmt: 100,
      invoiceAmount: 100,
      discAmt: 0,
    },
  ];
  assert.equal(apPaidCheckRegisterTotal(rows), 200);
});

test("missing check header falls back to sum of applied amounts", function () {
  const rows: ApPaymentApplication[] = [
    {
      tenantTag: "cpg",
      checkNum: "9",
      checkDate: "2024-01-01",
      vendorNum: "A",
      bank: "1",
      invoiceNum: "1",
      paymentAmount: 0,
      netAmt: 40,
      invoiceAmount: 40,
      discAmt: 0,
    },
    {
      tenantTag: "cpg",
      checkNum: "9",
      checkDate: "2024-01-01",
      vendorNum: "A",
      bank: "1",
      invoiceNum: "2",
      paymentAmount: null,
      netAmt: 60,
      invoiceAmount: 60,
      discAmt: 0,
    },
  ];
  assert.equal(apPaidCheckRegisterTotal(rows), 100);
});

test("AP paid SQL sources use applied grain and check-register rollup", function () {
  const paid = read("app/api/ap/paid/route.ts");
  const drill = read("app/lib/loadApDrilldown.ts");
  const mom = read("app/components/MomDashboard.tsx");
  assert.equal(paid.indexOf(AP_APPLIED_SQL) >= 0, true);
  assert.equal(drill.indexOf(AP_APPLIED_SQL) >= 0, true);
  assert.equal(paid.indexOf(AP_CHECK_KEY_GROUP_BY) >= 0, true);
  assert.equal(paid.indexOf(AP_CHECK_PAID_EXPR) >= 0, true);
  assert.equal(drill.indexOf(AP_CHECK_KEY_GROUP_BY) >= 0, true);
  assert.equal(drill.indexOf(AP_CHECK_PAID_EXPR) >= 0, true);
  assert.equal(paid.indexOf("as check_amount") >= 0, true);
  assert.equal(drill.indexOf("as check_amount") >= 0, true);
  assert.equal(drill.indexOf("check_amount_once") >= 0, true);
  assert.equal(drill.indexOf('label: "Applied $"') >= 0, true);
  assert.equal(drill.indexOf('label: "Check $"') >= 0, true);
  assert.doesNotMatch(
    paid,
    /COALESCE\([\s\S]{0,80}pay\.payment_amount[\s\S]{0,160}pay\.net_amt[\s\S]{0,80}\) as paid/
  );
  assert.doesNotMatch(
    drill,
    /COALESCE\([\s\S]{0,80}pay\.payment_amount[\s\S]{0,160}pay\.net_amt[\s\S]{0,80}\) as paid/
  );
  assert.match(mom, /AP_MOM_PAID_AMT_NOTE/);
  assert.match(mom, /section === ["']ap["']/);
});

test("pglite check-register SQL matches the JS aggregator on the #516 fixture", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(`
    CREATE TABLE filtered (
      tenant_tag text,
      check_num text,
      check_date date,
      vendor_num text,
      bank text,
      invoice_num text,
      check_amount numeric,
      net_amt numeric,
      invoice_amount numeric,
      discount numeric,
      ap_cash numeric
    );
    INSERT INTO filtered VALUES
      ('cpg', '033714', '2024-06-01', 'GOOD', '1', '072517', 665, NULL, 420, 0, NULL),
      ('cpg', '033714', '2024-06-01', 'GOOD', '1', '072665', 665, NULL, 245, 0, NULL);
  `);
  const result = await db.query(
    "WITH amounts AS (SELECT *, " +
      AP_APPLIED_SQL +
      " as applied FROM filtered) SELECT " +
      apCheckRegisterPaidSql("amounts") +
      " as paid, (SELECT json_agg(json_build_object('invoice', invoice_num, 'applied', applied) ORDER BY invoice_num) FROM amounts) as rows FROM amounts LIMIT 1"
  );
  const row = result.rows[0] as { paid: string | number; rows: { invoice: string; applied: string | number }[] };
  assert.equal(Number(row.paid), 665);
  assert.equal(row.rows.length, 2);
  assert.equal(Number(row.rows[0].applied), 420);
  assert.equal(Number(row.rows[1].applied), 245);
  const naive = await db.query("SELECT COALESCE(SUM(check_amount), 0) as inflated FROM filtered");
  assert.equal(Number((naive.rows[0] as { inflated: string | number }).inflated), 1330);
});

test("pglite #516 yb production shape uses net_amt applications, not the repeated header", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(`
    CREATE TABLE filtered (
      tenant_tag text,
      check_num text,
      check_date date,
      vendor_num text,
      bank text,
      invoice_num text,
      check_amount numeric,
      net_amt numeric,
      invoice_amount numeric,
      discount numeric,
      ap_cash numeric
    );
    INSERT INTO filtered VALUES
      ('yb', '033714', '2026-11-09', '01773', '11400000', '072517', 665, 420, 420, 0, NULL),
      ('yb', '033714', '2026-11-09', '01773', '11400000', '072665', 665, 245, 245, 0, NULL);
  `);
  const result = await db.query(
    "WITH amounts AS (SELECT *, " +
      AP_APPLIED_SQL +
      " as applied FROM filtered) SELECT " +
      apCheckRegisterPaidSql("amounts") +
      " as paid, (SELECT json_agg(json_build_object('invoice', invoice_num, 'applied', applied, 'invoice_amount', invoice_amount) ORDER BY invoice_num) FROM amounts) as rows FROM amounts LIMIT 1"
  );
  const row = result.rows[0] as {
    paid: string | number;
    rows: { invoice: string; applied: string | number; invoice_amount: string | number }[];
  };
  assert.equal(Number(row.paid), 665);
  assert.equal(row.rows.length, 2);
  assert.equal(Number(row.rows[0].applied), 420);
  assert.equal(Number(row.rows[1].applied), 245);
  assert.equal(Number(row.rows[0].invoice_amount), 420);
  assert.equal(Number(row.rows[1].invoice_amount), 245);
  const naive = await db.query("SELECT COALESCE(SUM(check_amount), 0) as inflated FROM filtered");
  assert.equal(Number((naive.rows[0] as { inflated: string | number }).inflated), 1330);
});
