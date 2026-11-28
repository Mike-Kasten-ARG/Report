import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { D_IDS, resetServicePglite, presentThenSign, seedEst3101Catalog, seedEst3101Draft } from "./_d_pglite";
import { setServiceSqlForTests } from "./dSql";
import { formatTaxRate } from "./dView";
import { createInvoiceFromSoldEstimate, derivedInvoiceTaxRate, getInvoice, recordPayment } from "./invoicesStore";

afterEach(function () {
  setServiceSqlForTests(null);
});

test("N5: derivedInvoiceTaxRate prefers a reconstituting rate and formatTaxRate keeps 8.75%", function () {
  assert.equal(derivedInvoiceTaxRate(7, 100, 0.07), 0.07);
  assert.equal(derivedInvoiceTaxRate(8.75, 100, 0.0875), 0.0875);
  assert.equal(derivedInvoiceTaxRate(7, 100, 0.0875), 0.07);
  assert.equal(derivedInvoiceTaxRate(0.09, 1.33, 0.0875), 0.0677);
  assert.equal(roundMoneyForTest(1.33 * derivedInvoiceTaxRate(0.09, 1.33, 0.0875)), 0.09);
  assert.equal(formatTaxRate(0.07), "7%");
  assert.equal(formatTaxRate(0.0875), "8.75%");
  assert.equal(formatTaxRate(0), "0%");
});

function roundMoneyForTest(n: number): number {
  return Math.round(n * 100) / 100;
}

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

async function fresh() {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  return sql;
}

test("invoice from sold option uses the server snapshot, not live catalog", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair, { ip: "198.51.100.10" });
  await sql("UPDATE public.service_parts SET price = price + 5000 WHERE tenant_id = $1::uuid", [D_IDS.tenant]);
  const created = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate, createdBy: "dana" });
  const invoice = created.invoice;
  assert.equal(created.existing, false);
  assert.equal(money(invoice.total), 1323.55);
  assert.ok(invoice.lines.length >= 2);
  assert.equal(invoice.status, "unpaid");
  assert.equal(invoice.pendingSync, true);
  assert.equal(invoice.optionName, "Repair");
});

test("second invoice create is 200-idempotent with existing:true and no duplicate", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const first = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  const second = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  assert.equal(first.existing, false);
  assert.equal(second.existing, true);
  assert.equal(first.invoice.id, second.invoice.id);
  const rows = await sql("SELECT count(*) n FROM public.service_invoices WHERE estimate_id = $1::uuid", [D_IDS.estimate]);
  assert.equal(Number(rows[0].n), 1);
});

test("partial payment maps Card (external) UI to DB card", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const created = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  const partial = await recordPayment(D_IDS.tenant, {
    invoiceId: created.id,
    amount: 500,
    method: "card",
    reference: "terminal-17",
  });
  assert.equal(partial.status, "partial");
  assert.equal(money(partial.paidTotal), 500);
  assert.equal(money(partial.balance), money(1323.55 - 500));
  assert.equal(partial.payments[0].method, "card");
  assert.equal(partial.payments[0].methodLabel, "Card (external)");
  const paid = await recordPayment(D_IDS.tenant, {
    invoiceId: created.id,
    amount: money(1323.55 - 500),
    method: "check",
    reference: "1001",
  });
  assert.equal(paid.status, "paid");
  assert.equal(money(paid.balance), 0);
  const loaded = await getInvoice(D_IDS.tenant, created.id);
  assert.equal(loaded.payments.length, 2);
});

test("payment larger than remaining balance is rejected", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const created = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  await assert.rejects(
    function () {
      return recordPayment(D_IDS.tenant, { invoiceId: created.id, amount: 99999, method: "cash" });
    },
    function (err: unknown) {
      return err instanceof Error && err.message === "Payment exceeds remaining balance";
    }
  );
});
