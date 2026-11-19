import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { ArHttpError } from "./errors";
import { countEmailLogForInvoice, createManualInvoice, listInvoices, mapInvoice, voidInvoice } from "./invoices";
import { AR_HELD_AUTOSEND_OFF, AR_HELD_NOT_OPEN, AR_HELD_OFF_LIST, arHeldTitle } from "./emailCopy";
import { setMcubedArSqlForTests, type ArSql } from "./sql";
import { createMemoryArSql, createMemoryArStore } from "./testHarness";

const actor = { userId: "user-master", username: "master" };
const MISSING_ID = "22222222-2222-2222-2222-222222222222";

type SqlCall = { text: string; values: unknown[] };

function capturingSql(inner: ArSql, calls: SqlCall[]): ArSql {
  function sql(stringsOrText: TemplateStringsArray | string, ...values: unknown[]) {
    const text =
      typeof stringsOrText === "string" ? stringsOrText : String.raw({ raw: stringsOrText });
    calls.push({ text: text, values: values });
    return inner(stringsOrText as TemplateStringsArray, ...values);
  }
  (sql as ArSql).transaction = inner.transaction;
  return sql as ArSql;
}

function invoiceUpdates(calls: SqlCall[]): SqlCall[] {
  const out: SqlCall[] = [];
  for (let i = 0; i < calls.length; i++) {
    if (/UPDATE\s+public\.mcubed_ar_invoices/i.test(calls[i].text)) out.push(calls[i]);
  }
  return out;
}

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
  const voided = await voidInvoice(invoice.id, { reason: "test" }, actor);
  assert.equal(voided.status, "void");
  assert.equal(voided.voidReason, "test");
  assert.equal(voided.voidedBy, actor.userId);
  assert.ok(voided.voidedAt);
});

test("voidInvoice writes trimmed reason, voided_by, and voided_at with bound params", async function () {
  const calls: SqlCall[] = [];
  const store = createMemoryArStore();
  setMcubedArSqlForTests(capturingSql(createMemoryArSql(store), calls));
  const invoice = await createManualInvoice(
    { customerName: "Acme", externalInvNo: "V-1", amountCents: 1000, invoiceDate: "2026-10-01" },
    actor
  );
  calls.length = 0;
  const voided = await voidInvoice(invoice.id, { reason: "  duplicate entry  " }, actor);
  assert.equal(voided.status, "void");
  assert.equal(voided.voidReason, "duplicate entry");
  assert.equal(voided.voidedBy, actor.userId);
  assert.ok(voided.voidedAt);
  const listed = await listInvoices({ status: "void" });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].voidReason, "duplicate entry");
  assert.equal(listed[0].voidedBy, actor.userId);

  const updates = invoiceUpdates(calls);
  assert.equal(updates.length, 1);
  const upd = updates[0];
  assert.match(upd.text, /void_reason\s*=/);
  assert.match(upd.text, /voided_by\s*=/);
  assert.match(upd.text, /voided_at\s*=\s*now\(\)/);
  assert.match(upd.text, /WHERE id =/);
  assert.match(upd.text, /status = 'open'/);
  assert.equal(upd.values.indexOf("duplicate entry") >= 0, true);
  assert.equal(upd.values.indexOf(actor.userId) >= 0, true);
  assert.equal(upd.values.indexOf(invoice.id) >= 0, true);
});

test("empty or whitespace void reason is 400 and issues no UPDATE", async function () {
  const calls: SqlCall[] = [];
  setMcubedArSqlForTests(capturingSql(createMemoryArSql(createMemoryArStore()), calls));
  const invoice = await createManualInvoice(
    { customerName: "Acme", externalInvNo: "V-2", amountCents: 1000, invoiceDate: "2026-10-01" },
    actor
  );
  calls.length = 0;
  await assert.rejects(
    function () {
      return voidInvoice(invoice.id, { reason: "" }, actor);
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 400);
      assert.equal(err.message, "reason is required");
      return true;
    }
  );
  await assert.rejects(
    function () {
      return voidInvoice(invoice.id, { reason: "   " }, actor);
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 400);
      assert.equal(err.message, "reason is required");
      return true;
    }
  );
  assert.equal(invoiceUpdates(calls).length, 0);
  const listed = await listInvoices();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].status, "open");
  assert.equal(listed[0].voidReason, null);
});

test("missing invoice is 404 and does not UPDATE another invoice", async function () {
  const calls: SqlCall[] = [];
  const store = createMemoryArStore();
  setMcubedArSqlForTests(capturingSql(createMemoryArSql(store), calls));
  const invoice = await createManualInvoice(
    {
      tenantId: "11111111-1111-1111-1111-111111111111",
      customerName: "Y&B",
      externalInvNo: "V-3",
      amountCents: 1000,
      invoiceDate: "2026-10-01",
    },
    actor
  );
  calls.length = 0;
  await assert.rejects(
    function () {
      return voidInvoice(MISSING_ID, { reason: "should not write" }, actor);
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 404);
      return true;
    }
  );
  const updates = invoiceUpdates(calls);
  for (let i = 0; i < updates.length; i++) {
    assert.equal(updates[i].values.indexOf(invoice.id), -1);
    assert.equal(updates[i].values.indexOf(MISSING_ID) >= 0, true);
  }
  assert.equal(store.invoices.length, 1);
  assert.equal(store.invoices[0].status, "open");
  assert.equal(store.invoices[0].void_reason, null);
  const listed = await listInvoices();
  assert.equal(listed[0].status, "open");
  assert.equal(listed[0].voidReason, null);
});

test("invoice email maps hold error and sendGate from the API row", function () {
  const offList = mapInvoice({
    id: "11111111-1111-1111-1111-111111111111",
    source: "template",
    customer_name: "Acme",
    customer_key: "acme",
    amount_cents: 1000,
    invoice_date: "2026-11-10",
    status: "open",
    email_status: "held",
    to_email: "qa-offlist@qa.invalid",
    email_error: "Held: needs CPO approval",
  });
  assert.equal(offList.voidReason, null);
  assert.equal(offList.voidedBy, null);
  assert.equal(offList.voidedAt, null);
  const withVoid = mapInvoice({
    id: "11111111-1111-1111-1111-111111111114",
    source: "manual",
    customer_name: "Acme",
    customer_key: "acme",
    amount_cents: 1000,
    invoice_date: "2026-11-10",
    status: "void",
    void_reason: "duplicate",
    voided_by: "user-master",
    voided_at: "2026-11-10T15:00:00.000Z",
  });
  assert.equal(withVoid.voidReason, "duplicate");
  assert.equal(withVoid.voidedBy, "user-master");
  assert.equal(withVoid.voidedAt, "2026-11-10T15:00:00.000Z");
  assert.equal(offList.email && offList.email.error, "Held: needs CPO approval");
  assert.equal(offList.email && offList.email.sendGate, "held");
  assert.equal(
    arHeldTitle({
      error: offList.email && offList.email.error,
      sendGate: offList.email && offList.email.sendGate,
      invoiceStatus: offList.status,
      emailStatus: offList.email && offList.email.status,
    }),
    AR_HELD_OFF_LIST
  );

  const autosendOff = mapInvoice({
    id: "11111111-1111-1111-1111-111111111112",
    source: "template",
    customer_name: "Acme",
    customer_key: "acme",
    amount_cents: 1000,
    invoice_date: "2026-11-10",
    status: "open",
    email_status: "held",
    to_email: "mike@nipseytech.com",
    email_error: "Held: needs CPO approval",
  });
  assert.equal(autosendOff.email && autosendOff.email.sendGate, "allowed");
  assert.equal(
    arHeldTitle({
      error: autosendOff.email && autosendOff.email.error,
      sendGate: autosendOff.email && autosendOff.email.sendGate,
      invoiceStatus: autosendOff.status,
      emailStatus: autosendOff.email && autosendOff.email.status,
    }),
    AR_HELD_AUTOSEND_OFF
  );

  const notOpen = mapInvoice({
    id: "11111111-1111-1111-1111-111111111113",
    source: "template",
    customer_name: "Acme",
    customer_key: "acme",
    amount_cents: 1000,
    invoice_date: "2026-11-10",
    status: "paid",
    email_status: "held",
    to_email: "mike@nipseytech.com",
    email_error: "Invoice is not open",
  });
  assert.equal(
    arHeldTitle({
      error: notOpen.email && notOpen.email.error,
      sendGate: notOpen.email && notOpen.email.sendGate,
      invoiceStatus: notOpen.status,
      emailStatus: notOpen.email && notOpen.email.status,
    }),
    AR_HELD_NOT_OPEN
  );
});
