import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { generateDueInvoices, readInvoiceCounter } from "./generate";
import { listInvoices } from "./invoices";
import { formatInvoiceNumber } from "./numbering";
import { setMcubedArSqlForTests } from "./sql";
import { createTemplate } from "./templates";
import { createMemoryArSql, createMemoryArStore } from "./testHarness";

const actor = { userId: "user-master", username: "master" };

afterEach(function () {
  setMcubedArSqlForTests(null);
});

test("formatInvoiceNumber is MCBI-000001", function () {
  assert.equal(formatInvoiceNumber(1), "MCBI-000001");
  assert.equal(formatInvoiceNumber(12), "MCBI-000012");
});

test("generateDueInvoices is idempotent and does not burn the counter", async function () {
  const store = createMemoryArStore();
  setMcubedArSqlForTests(createMemoryArSql(store));
  await createTemplate({
    customerName: "MG",
    cycle: "quarterly",
    amountCents: 240000,
    recipientEmail: "mike@nipseytech.com",
    startDate: "2026-10-18",
    autoSend: true,
    createdBy: actor.userId,
  });
  assert.equal(await readInvoiceCounter(), 1);
  const first = await generateDueInvoices("2026-10-18");
  assert.equal(first.created.length, 1);
  assert.equal(first.created[0].mcbiNumber, "MCBI-000001");
  assert.equal(first.created[0].periodStart, "2026-10-18");
  assert.equal(first.created[0].periodEnd, "2027-01-17");
  assert.equal(first.created[0].email && first.created[0].email.status, "pending");
  assert.equal(first.created[0].email && first.created[0].email.deliveryStatus, null);
  assert.equal(await readInvoiceCounter(), 2);
  const second = await generateDueInvoices("2026-10-18");
  assert.equal(second.created.length, 0);
  assert.equal(await readInvoiceCounter(), 2);
  const listed = await listInvoices({ source: "template" });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].email && listed[0].email.status, "pending");
  assert.equal(listed[0].email && listed[0].email.resendId, null);
  assert.equal(listed[0].email && listed[0].email.toEmail, "mike@nipseytech.com");
});

test("dryRun reports wouldCreate and writes nothing", async function () {
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
  await createTemplate({
    customerName: "MG",
    cycle: "quarterly",
    amountCents: 240000,
    recipientEmail: "mike@nipseytech.com",
    startDate: "2026-10-18",
    createdBy: actor.userId,
  });
  const dry = await generateDueInvoices("2026-10-18", { dryRun: true });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.wouldCreate.length, 1);
  assert.equal(dry.created.length, 0);
  assert.equal(await readInvoiceCounter(), 1);
  assert.equal((await listInvoices()).length, 0);
});
