import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { D_IDS, presentThenSign, resetServicePglite, seedEst3101Catalog, seedEst3101Draft } from "./_d_pglite";
import { setServiceSqlForTests } from "./dSql";
import { createInvoiceFromSoldEstimate } from "./invoicesStore";
import {
  emailInvoiceCsv,
  emailPendingErpInvoicesForTenant,
  emailPendingErpInvoicesNightly,
} from "./invoiceEmail";
import { setServiceMailerForTests, type ServiceMailSend } from "./serviceMail";

afterEach(function () {
  setServiceSqlForTests(null);
  setServiceMailerForTests(null);
});

async function soldInvoice() {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const invoice = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  return { sql: sql, invoice: invoice };
}

test("email invoice CSV uses the edited To and does not send when unconfigured", async function () {
  const { invoice } = await soldInvoice();
  const sent: ServiceMailSend[] = [];
  setServiceMailerForTests({
    configured: function () {
      return false;
    },
    send: async function (opts) {
      sent.push(opts);
    },
  });
  const none = await emailInvoiceCsv(D_IDS.tenant, invoice.id, "office@example.com");
  assert.equal(none.configured, false);
  assert.equal(none.sent, false);
  assert.equal(none.error, "Email isn't configured.");
  assert.equal(sent.length, 0);

  setServiceMailerForTests({
    configured: function () {
      return true;
    },
    send: async function (opts) {
      sent.push(opts);
    },
  });
  const ok = await emailInvoiceCsv(D_IDS.tenant, invoice.id, "  billing@example.com ");
  assert.equal(ok.sent, true);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ["billing@example.com"]);
  assert.match(String(sent[0].attachments && sent[0].attachments[0] && sent[0].attachments[0].filename), /INV-/);
  const csv = Buffer.from(sent[0].attachments![0].content).toString("utf8");
  assert.match(csv, /invoice_number/);
  assert.match(csv, /pending_sync/);
});

test("nightly ERP CSV is idempotent per UTC night and skips without company_email", async function () {
  const { sql, invoice } = await soldInvoice();
  const sent: ServiceMailSend[] = [];
  setServiceMailerForTests({
    configured: function () {
      return true;
    },
    send: async function (opts) {
      sent.push(opts);
    },
  });
  const missing = await emailPendingErpInvoicesForTenant(D_IDS.tenant, "2026-11-27");
  assert.equal(missing.reason, "no_accounting_address");
  assert.equal(sent.length, 0);

  await sql("UPDATE public.service_settings SET company_email = $2 WHERE tenant_id = $1::uuid", [
    D_IDS.tenant,
    "ap@maplegrove.example",
  ]);
  const first = await emailPendingErpInvoicesNightly(new Date("2026-11-27T18:00:00.000Z"));
  assert.equal(first.configured, true);
  assert.equal(first.tenants[0].sent, true);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ["ap@maplegrove.example"]);
  const csv = Buffer.from(sent[0].attachments![0].content).toString("utf8");
  assert.match(csv, new RegExp(String(invoice.number)));

  const second = await emailPendingErpInvoicesNightly(new Date("2026-11-27T22:00:00.000Z"));
  assert.equal(second.tenants[0].skipped, true);
  assert.equal(second.tenants[0].reason, "already_sent");
  assert.equal(sent.length, 1);
});

test("invalid To is 400 and the mock sender is not called", async function () {
  const { invoice } = await soldInvoice();
  let calls = 0;
  setServiceMailerForTests({
    configured: function () {
      return true;
    },
    send: async function () {
      calls += 1;
    },
  });
  await assert.rejects(
    function () {
      return emailInvoiceCsv(D_IDS.tenant, invoice.id, "not-an-email");
    },
    function (err: unknown) {
      return err instanceof Error && /To email/.test(err.message);
    }
  );
  assert.equal(calls, 0);
});
