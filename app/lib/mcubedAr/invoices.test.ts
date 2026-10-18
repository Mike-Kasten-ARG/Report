import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { ArHttpError } from "./errors";
import { countEmailLogForInvoice, createManualInvoice, listInvoices, voidInvoice } from "./invoices";
import { setMcubedArSqlForTests } from "./sql";
import { createMemoryArSql, createMemoryArStore } from "./testHarness";

const actor = { userId: "user-master", username: "master" };

afterEach(function () {
  setMcubedArSqlForTests(null);
});

test("duplicate external invoice number per customer is 409", async function () {
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
  const first = await createManualInvoice(
    { customerName: "Acme", externalInvNo: "A-100", amountCents: 1000, invoiceDate: "2026-10-01" },
    actor
  );
  assert.equal(first.email, null);
  assert.equal(await countEmailLogForInvoice(first.id), 0);
  await assert.rejects(
    function () {
      return createManualInvoice(
        { customerName: "Acme", externalInvNo: "a-100", amountCents: 2000, invoiceDate: "2026-10-02" },
        actor
      );
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 409);
      return true;
    }
  );
  const other = await createManualInvoice(
    { customerName: "Other Co", externalInvNo: "A-100", amountCents: 1000, invoiceDate: "2026-10-01" },
    actor
  );
  assert.equal(other.externalInvNo, "A-100");
});

test("amountCents must be a safe integer and tenantId must exist", async function () {
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
  await assert.rejects(
    function () {
      return createManualInvoice(
        { customerName: "Acme", externalInvNo: "F-1", amountCents: 10.5, invoiceDate: "2026-10-01" },
        actor
      );
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 400);
      return true;
    }
  );
  await assert.rejects(
    function () {
      return createManualInvoice(
        {
          tenantId: "22222222-2222-2222-2222-222222222222",
          customerName: "Acme",
          externalInvNo: "F-2",
          amountCents: 100,
          invoiceDate: "2026-10-01",
        },
        actor
      );
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 400);
      return true;
    }
  );
});

test("manual invoice never writes an email_log row", async function () {
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
  const invoice = await createManualInvoice(
    { tenantId: "11111111-1111-1111-1111-111111111111", customerName: "Y&B", externalInvNo: "YB-9", amountCents: 500, invoiceDate: "2026-10-18" },
    actor
  );
  assert.equal(invoice.source, "manual");
  assert.equal(invoice.mcbiNumber, null);
  assert.equal(invoice.email, null);
  assert.equal(await countEmailLogForInvoice(invoice.id), 0);
  const listed = await listInvoices({ source: "manual" });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].email, null);
  const voided = await voidInvoice(invoice.id, { reason: "test" });
  assert.equal(voided.status, "void");
});
