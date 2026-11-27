import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { D_IDS, openServicePglite, seedEst3101Catalog, seedEst3101Draft } from "./_d_pglite";
import { setServiceSqlForTests } from "./_d_server";
import { signEstimate, snapshotEstimatePrices } from "./estimatesStore";
import { createInvoiceFromSoldEstimate, getInvoice, recordPayment } from "./invoicesStore";

afterEach(function () {
  setServiceSqlForTests(null);
});

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

test("invoice from sold option uses the server snapshot, not live catalog", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await snapshotEstimatePrices(D_IDS.tenant, D_IDS.estimate);
  await signEstimate(D_IDS.tenant, D_IDS.estimate, {
    optionId: D_IDS.optionRepair,
    signedBy: "Rosa Alvarez",
    agreed: true,
    ip: "198.51.100.10",
  });
  await sql`UPDATE public.service_parts SET price = price + 5000 WHERE tenant_id = ${D_IDS.tenant}::uuid`;
  const invoice = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate, createdBy: "dana" });
  assert.equal(money(invoice.total), 1323.55);
  assert.ok(invoice.lines.length >= 2);
  assert.equal(invoice.status, "unpaid");
  assert.equal(invoice.optionName, "Repair");
});

test("partial payment updates running balance; methods include card-external", async function () {
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await snapshotEstimatePrices(D_IDS.tenant, D_IDS.estimate);
  await signEstimate(D_IDS.tenant, D_IDS.estimate, {
    optionId: D_IDS.optionRepair,
    signedBy: "Rosa Alvarez",
    agreed: true,
  });
  const created = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  const partial = await recordPayment(D_IDS.tenant, {
    invoiceId: created.id,
    amount: 500,
    method: "card-external",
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
  const { sql } = await openServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await snapshotEstimatePrices(D_IDS.tenant, D_IDS.estimate);
  await signEstimate(D_IDS.tenant, D_IDS.estimate, {
    optionId: D_IDS.optionRepair,
    signedBy: "Rosa Alvarez",
    agreed: true,
  });
  const created = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  await assert.rejects(
    function () {
      return recordPayment(D_IDS.tenant, { invoiceId: created.id, amount: 99999, method: "cash" });
    },
    function (err: unknown) {
      return err instanceof Error && err.message === "Payment exceeds remaining balance";
    }
  );
});
