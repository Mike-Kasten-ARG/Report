import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { ArHttpError } from "./errors";
import { generateDueInvoices, readInvoiceCounter } from "./generate";
import { listInvoices } from "./invoices";
import { formatInvoiceNumber } from "./numbering";
import { setMcubedArSqlForTests } from "./sql";
import { createTemplate, updateTemplate } from "./templates";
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

test("generation skips paused templates and does not backfill on resume", async function () {
  const store = createMemoryArStore();
  setMcubedArSqlForTests(createMemoryArSql(store));
  const template = await createTemplate({
    customerName: "Paused Co",
    cycle: "monthly",
    amountCents: 1000,
    recipientEmail: "mike@nipseytech.com",
    startDate: "2026-01-18",
    autoSend: true,
    createdBy: actor.userId,
  });
  const first = await generateDueInvoices("2026-01-18");
  assert.equal(first.created.length, 1);
  assert.equal(first.created[0].periodStart, "2026-01-18");
  await updateTemplate(template.id, { active: false });
  const paused = await generateDueInvoices("2026-04-18");
  assert.equal(paused.created.length, 0);
  await updateTemplate(template.id, { active: true });
  store.templates[0].resumed_at = "2026-10-18";
  const resumed = await generateDueInvoices("2026-10-18");
  assert.equal(resumed.created.length, 1);
  assert.equal(resumed.created[0].periodStart, "2026-10-18");
  const listed = await listInvoices({ source: "template" });
  assert.equal(listed.length, 2);
});

test("a past-start template generates only the current period", async function () {
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
  await createTemplate({
    customerName: "Past Start",
    cycle: "monthly",
    amountCents: 1000,
    recipientEmail: "mike@nipseytech.com",
    startDate: "2026-01-18",
    autoSend: true,
    createdBy: actor.userId,
  });
  const first = await generateDueInvoices("2026-10-18");
  assert.equal(first.created.length, 1);
  assert.equal(first.created[0].periodStart, "2026-10-18");
  const second = await generateDueInvoices("2026-11-18");
  assert.equal(second.created.length, 1);
  assert.equal(second.created[0].periodStart, "2026-11-18");
  const listed = await listInvoices({ source: "template" });
  assert.equal(listed.length, 2);
});

test("email_log is held unless auto_send and allowlisted", async function () {
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
  await createTemplate({
    customerName: "Held Co",
    cycle: "monthly",
    amountCents: 1000,
    recipientEmail: "other@example.com",
    startDate: "2026-10-18",
    autoSend: true,
    createdBy: actor.userId,
  });
  const heldGate = await generateDueInvoices("2026-10-18");
  assert.equal(heldGate.created[0].email && heldGate.created[0].email.status, "held");

  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
  await createTemplate({
    customerName: "No Auto",
    cycle: "monthly",
    amountCents: 1000,
    recipientEmail: "mike@nipseytech.com",
    startDate: "2026-10-18",
    autoSend: false,
    createdBy: actor.userId,
  });
  const heldAuto = await generateDueInvoices("2026-10-18");
  assert.equal(heldAuto.created[0].email && heldAuto.created[0].email.status, "held");
});

test("start date and cycle cannot change after an invoice exists", async function () {
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
  const template = await createTemplate({
    customerName: "Locked",
    cycle: "monthly",
    amountCents: 1000,
    recipientEmail: "mike@nipseytech.com",
    startDate: "2026-10-18",
    createdBy: actor.userId,
  });
  await generateDueInvoices("2026-10-18");
  await assert.rejects(
    function () {
      return updateTemplate(template.id, { startDate: "2026-11-01" });
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 409);
      return true;
    }
  );
  await assert.rejects(
    function () {
      return updateTemplate(template.id, { cycle: "quarterly" });
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 409);
      return true;
    }
  );
});

test("template booleans reject string false", async function () {
  setMcubedArSqlForTests(createMemoryArSql(createMemoryArStore()));
  await assert.rejects(
    function () {
      return createTemplate({
        customerName: "Bool",
        cycle: "monthly",
        amountCents: 1000,
        recipientEmail: "mike@nipseytech.com",
        startDate: "2026-10-18",
        autoSend: "false",
      });
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 400);
      return true;
    }
  );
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
