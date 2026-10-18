import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { ArHttpError } from "./errors";
import { generateDueInvoices } from "./generate";
import { countEmailLogForInvoice, createManualInvoice, markInvoicePaid, undoInvoicePaid } from "./invoices";
import { getBalance, listBalanceAudit, listLedger, setBalance } from "./ledger";
import { getArSummary } from "./summary";
import { createPayable, voidPayable } from "./payables";
import { setMcubedArSqlForTests } from "./sql";
import { createTemplate } from "./templates";
import { createMemoryArSql, createMemoryArStore } from "./testHarness";

const actor = { userId: "user-master", username: "master" };

function useMemory() {
  const store = createMemoryArStore();
  setMcubedArSqlForTests(createMemoryArSql(store));
  return store;
}

afterEach(function () {
  setMcubedArSqlForTests(null);
});

test("newBalanceCents must be a required safe integer", async function () {
  useMemory();
  await assert.rejects(function () {
    return setBalance({ newBalanceCents: "10000", note: "string" }, actor);
  }, ArHttpError);
  await assert.rejects(function () {
    return setBalance({ newBalanceCents: 10.5, note: "fraction" }, actor);
  }, ArHttpError);
});

test("setBalance writes an adjustment plus a required-note audit row", async function () {
  useMemory();
  await assert.rejects(function () {
    return setBalance({ newBalanceCents: 10000, note: "  " }, actor);
  }, ArHttpError);
  const result = await setBalance({ newBalanceCents: 10000, note: "Opening float" }, actor);
  assert.equal(result.balanceCents, 10000);
  assert.ok(result.auditId);
  assert.equal(await getBalance(), 10000);
  const audit = await listBalanceAudit();
  assert.equal(audit.length, 1);
  assert.equal(audit[0].oldCents, 0);
  assert.equal(audit[0].newCents, 10000);
  assert.equal(audit[0].deltaCents, 10000);
  assert.equal(audit[0].note, "Opening float");
  assert.equal(audit[0].username, "master");
  const ledger = await listLedger();
  assert.equal(ledger.rows.length, 1);
  assert.equal(ledger.rows[0].entryType, "adjustment");
  assert.equal(ledger.rows[0].amountCents, 10000);
  assert.equal(ledger.rows[0].runningBalanceCents, 10000);
  assert.match(ledger.rows[0].createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
});

test("payable create subtracts and void reverses without deleting", async function () {
  useMemory();
  await setBalance({ newBalanceCents: 10000, note: "seed" }, actor);
  const payable = await createPayable({ paidDate: "2026-10-18", payee: "ADP", amountCents: 2500, memo: "payroll" }, actor);
  assert.equal(payable.amountCents, 2500);
  assert.equal(await getBalance(), 7500);
  const voided = await voidPayable(payable.id, { reason: "entered twice" }, actor);
  assert.ok(voided.voidedAt);
  assert.equal(voided.voidReason, "entered twice");
  assert.equal(await getBalance(), 10000);
  const ledger = await listLedger({ limit: 20 });
  const types = ledger.rows.map(function (row) {
    return row.entryType;
  });
  assert.ok(types.indexOf("payable") >= 0);
  assert.ok(types.indexOf("payable_void") >= 0);
});

test("mark-paid and undo write ledger rows; double mark-paid is 409 with one paid row", async function () {
  useMemory();
  const invoice = await createManualInvoice(
    {
      customerName: "MG",
      externalInvNo: "EXT-1",
      amountCents: 4000,
      invoiceDate: "2026-10-18",
    },
    actor
  );
  const paid = await markInvoicePaid(invoice.id, { paidDate: "2026-10-18" }, actor);
  assert.equal(paid.invoice.status, "paid");
  assert.equal(paid.balanceCents, 4000);
  await assert.rejects(
    function () {
      return markInvoicePaid(invoice.id, { paidDate: "2026-10-18" }, actor);
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 409);
      return true;
    }
  );
  const ledger = await listLedger({ limit: 20 });
  const paidRows = ledger.rows.filter(function (row) {
    return row.entryType === "invoice_paid";
  });
  assert.equal(paidRows.length, 1);
  const undone = await undoInvoicePaid(invoice.id, actor);
  assert.equal(undone.invoice.status, "open");
  assert.equal(undone.invoice.paidDate, null);
  assert.equal(undone.balanceCents, 0);
});

test("undoInvoicePaid dates the reversal at the original paid_date", async function () {
  useMemory();
  const invoice = await createManualInvoice(
    {
      customerName: "MG",
      externalInvNo: "EXT-MTD",
      amountCents: 4000,
      invoiceDate: "2026-09-01",
    },
    actor
  );
  await markInvoicePaid(invoice.id, { paidDate: "2026-10-18" }, actor);
  await undoInvoicePaid(invoice.id, actor);
  const ledger = await listLedger({ limit: 20 });
  const unpaid = ledger.rows.filter(function (row) {
    return row.entryType === "invoice_unpaid";
  });
  assert.equal(unpaid.length, 1);
  assert.equal(unpaid[0].effectiveDate, "2026-10-18");
  const summary = await getArSummary(new Date("2026-10-18T16:00:00-04:00"));
  assert.equal(summary.paidMtdCents, 0);
});

test("template generate still uses bank math after mark-paid", async function () {
  useMemory();
  await createTemplate({
    customerName: "MG",
    cycle: "quarterly",
    amountCents: 240000,
    recipientEmail: "mike@nipseytech.com",
    startDate: "2026-10-18",
    autoSend: true,
    createdBy: actor.userId,
  });
  const generated = await generateDueInvoices("2026-10-18");
  assert.equal(generated.created.length, 1);
  const paid = await markInvoicePaid(generated.created[0].id, { paidDate: "2026-10-18" }, actor);
  assert.equal(paid.balanceCents, 240000);
  assert.equal(await countEmailLogForInvoice(generated.created[0].id), 1);
});
