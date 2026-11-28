import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { D_IDS, presentThenSign, resetServicePglite, seedEst3101Catalog, seedEst3101Draft } from "./_d_pglite";
import { setServiceSqlForTests } from "./dSql";
import { createInvoiceFromSoldEstimate } from "./invoicesStore";
import {
  asEmailAddress,
  claimNightlyErpSend,
  emailInvoiceCsv,
  emailPendingErpInvoicesForTenant,
  emailPendingErpInvoicesNightly,
  ERP_NIGHTLY_TEMPLATE,
  INVOICE_EMAIL_TEMPLATE,
  listPendingErpInvoiceRows,
  nightlyErpClaimId,
  utcNight,
} from "./invoiceEmail";
import { setServiceMailerForTests, type ServiceMailSend } from "./serviceMail";

afterEach(function () {
  setServiceSqlForTests(null);
  setServiceMailerForTests(null);
});

function errStatus(err: unknown): number {
  return err && typeof err === "object" && "status" in err ? Number((err as { status: number }).status) : 0;
}

async function soldInvoice() {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const created = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  return { sql: sql, invoice: created.invoice };
}

function configuredMailer(sent: ServiceMailSend[], failFirst = 0, explode?: string) {
  let fails = failFirst;
  setServiceMailerForTests({
    configured: function () {
      return true;
    },
    send: async function (opts) {
      if (fails > 0) {
        fails -= 1;
        throw new Error(explode || "smtp 550 secret");
      }
      sent.push(opts);
    },
  });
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

  configuredMailer(sent);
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
  configuredMailer(sent);
  const missing = await emailPendingErpInvoicesForTenant(D_IDS.tenant, "2026-11-27");
  assert.equal(missing.reason, "no_accounting_address");
  assert.equal(sent.length, 0);

  await sql("UPDATE public.service_settings SET company_email = $2 WHERE tenant_id = $1::uuid", [
    D_IDS.tenant,
    "ap@maplegrove.example",
  ]);
  const first = await emailPendingErpInvoicesNightly(new Date("2026-11-27T18:00:00.000Z"));
  assert.equal(first.configured, true);
  assert.equal(first.night, "2026-11-27");
  assert.equal(first.tenants[0].sent, true);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ["ap@maplegrove.example"]);
  const csv = Buffer.from(sent[0].attachments![0].content).toString("utf8");
  assert.match(csv, new RegExp(String(invoice.number)));

  const second = await emailPendingErpInvoicesNightly(new Date("2026-11-27T22:00:00.000Z"));
  assert.equal(second.tenants[0].skipped, true);
  assert.equal(second.tenants[0].reason, "already_sent");
  assert.equal(sent.length, 1);

  const etLate = utcNight(new Date("2026-11-27T23:30:00-05:00"));
  assert.equal(etLate, "2026-11-28");
});

test("EM7: To regex rejects local-only and 1-char TLD addresses", async function () {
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
  const bad = ["not-an-email", "a@b", "user@localhost", "a@b.c", "foo@bar@baz.com"];
  for (let i = 0; i < bad.length; i++) {
    assert.equal(asEmailAddress(bad[i]), null);
    await assert.rejects(
      function () {
        return emailInvoiceCsv(D_IDS.tenant, invoice.id, bad[i]);
      },
      function (err: unknown) {
        return errStatus(err) === 400 && err instanceof Error && /To email/.test(err.message);
      }
    );
  }
  assert.equal(calls, 0);
  assert.equal(asEmailAddress("billing@example.com"), "billing@example.com");
});

test("per-invoice throttle is 409 on a second send inside the window", async function () {
  const { invoice } = await soldInvoice();
  const sent: ServiceMailSend[] = [];
  configuredMailer(sent);
  const ok = await emailInvoiceCsv(D_IDS.tenant, invoice.id, "billing@example.com");
  assert.equal(ok.sent, true);
  await assert.rejects(
    function () {
      return emailInvoiceCsv(D_IDS.tenant, invoice.id, "billing@example.com");
    },
    function (err: unknown) {
      return errStatus(err) === 409 && err instanceof Error && /too recently/.test(err.message);
    }
  );
  assert.equal(sent.length, 1);
});

test("EM14: void invoices cannot be emailed and are omitted from the nightly list", async function () {
  const { sql, invoice } = await soldInvoice();
  await sql("UPDATE public.service_invoices SET status='void', voided_at=now() WHERE id=$1::uuid", [invoice.id]);
  await assert.rejects(
    function () {
      return emailInvoiceCsv(D_IDS.tenant, invoice.id, "billing@example.com");
    },
    function (err: unknown) {
      return errStatus(err) === 400 && err instanceof Error && /void/.test(err.message);
    }
  );
  const pending = await listPendingErpInvoiceRows(D_IDS.tenant);
  assert.equal(pending.length, 0);
});

test("EM8: pending list is tenant-scoped", async function () {
  await soldInvoice();
  const other = await listPendingErpInvoiceRows(D_IDS.otherTenant);
  assert.equal(other.length, 0);
  const mine = await listPendingErpInvoiceRows(D_IDS.tenant);
  assert.ok(mine.length > 0);
});

test("EM11: invoices with external_ref are omitted from the pending list", async function () {
  const { sql, invoice } = await soldInvoice();
  await sql("UPDATE public.service_invoices SET external_ref = $2 WHERE id=$1::uuid", [invoice.id, "ERP-1"]);
  const pending = await listPendingErpInvoiceRows(D_IDS.tenant);
  assert.equal(pending.length, 0);
});

test("EM9+EM13: failed send is not recorded as sent; mailer exception is not echoed", async function () {
  const { sql, invoice } = await soldInvoice();
  await sql("UPDATE public.service_settings SET company_email = $2 WHERE tenant_id = $1::uuid", [
    D_IDS.tenant,
    "ap@maplegrove.example",
  ]);
  const sent: ServiceMailSend[] = [];
  configuredMailer(sent, 1, "smtp 550 secret");
  const failed = await emailPendingErpInvoicesForTenant(D_IDS.tenant, "2026-11-27");
  assert.equal(failed.sent, false);
  assert.equal(failed.reason, "send_failed");
  assert.equal(failed.error, "Email send failed");
  assert.notEqual(failed.error, "smtp 550 secret");
  const row = (
    await sql("SELECT status, sent_at, error FROM public.service_notifications WHERE template=$1 AND tenant_id=$2::uuid", [
      "invoice-erp-nightly",
      D_IDS.tenant,
    ])
  )[0];
  assert.equal(row.status, "failed");
  assert.equal(row.sent_at, null);
  assert.equal(row.error, "Email send failed");

  const retried = await emailPendingErpInvoicesForTenant(D_IDS.tenant, "2026-11-27");
  assert.equal(retried.sent, true);
  assert.equal(sent.length, 1);
  const after = (
    await sql("SELECT status, sent_at FROM public.service_notifications WHERE template=$1 AND tenant_id=$2::uuid", [
      "invoice-erp-nightly",
      D_IDS.tenant,
    ])
  )[0];
  assert.equal(after.status, "sent");
  assert.ok(after.sent_at);
  void invoice;
});

test("UUIDv5 nightly claim is idempotent; overlapping inserts share one id", async function () {
  const { sql } = await soldInvoice();
  const night = "2026-11-27";
  const expected = nightlyErpClaimId(D_IDS.tenant, night);
  const a = await claimNightlyErpSend(D_IDS.tenant, "ap@maplegrove.example", night);
  const b = await claimNightlyErpSend(D_IDS.tenant, "ap@maplegrove.example", night);
  assert.equal(a, expected);
  assert.equal(b, null);
  const n = await sql("SELECT count(*) n FROM public.service_notifications WHERE id=$1::uuid", [expected]);
  assert.equal(Number(n[0].n), 1);
  const queued = await sql("SELECT sent_at, status FROM public.service_notifications WHERE id=$1::uuid", [expected]);
  assert.equal(queued[0].status, "queued");
  assert.equal(queued[0].sent_at, null);
});

test("disabled service_tenant_access tenants are skipped by the nightly cron", async function () {
  const { sql } = await soldInvoice();
  await sql("UPDATE public.service_settings SET company_email = $2 WHERE tenant_id = $1::uuid", [
    D_IDS.tenant,
    "ap@maplegrove.example",
  ]);
  await sql("UPDATE public.service_tenant_access SET enabled = FALSE WHERE tenant_id = $1::uuid", [D_IDS.tenant]);
  const sent: ServiceMailSend[] = [];
  configuredMailer(sent);
  const result = await emailPendingErpInvoicesNightly(new Date("2026-11-27T18:00:00.000Z"));
  assert.equal(result.tenants.length, 0);
  assert.equal(sent.length, 0);
});

test("N-E1: concurrent invoice emails share one queued claim", async function () {
  const { invoice } = await soldInvoice();
  const sent: ServiceMailSend[] = [];
  configuredMailer(sent);
  const r = await Promise.allSettled([
    emailInvoiceCsv(D_IDS.tenant, invoice.id, "a@example.com"),
    emailInvoiceCsv(D_IDS.tenant, invoice.id, "b@example.com"),
  ]);
  const ok = r.filter(function (x) {
    return x.status === "fulfilled";
  }).length;
  const conflict = r.filter(function (x) {
    return x.status === "rejected" && errStatus((x as PromiseRejectedResult).reason) === 409;
  }).length;
  assert.equal(ok, 1);
  assert.equal(conflict, 1);
  assert.equal(sent.length, 1);
});

test("N-E2: stale queued nightly claim is reclaimed with a warning", async function () {
  const { sql } = await soldInvoice();
  await sql("UPDATE public.service_settings SET company_email = $2 WHERE tenant_id = $1::uuid", [
    D_IDS.tenant,
    "ap@maplegrove.example",
  ]);
  const night = "2026-11-27";
  const id = nightlyErpClaimId(D_IDS.tenant, night);
  const claimed = await claimNightlyErpSend(D_IDS.tenant, "ap@maplegrove.example", night);
  assert.equal(claimed, id);
  await sql("UPDATE public.service_notifications SET created_at = clock_timestamp() - interval '31 minutes' WHERE id=$1::uuid", [
    id,
  ]);
  const warnings: string[] = [];
  const orig = console.warn;
  console.warn = function (msg) {
    warnings.push(String(msg));
  };
  try {
    const sent: ServiceMailSend[] = [];
    configuredMailer(sent);
    const result = await emailPendingErpInvoicesForTenant(D_IDS.tenant, night);
    assert.equal(result.sent, true);
    assert.equal(sent.length, 1);
    assert.ok(
      warnings.some(function (w) {
        return /stale queued claim reclaimed/.test(w);
      })
    );
  } finally {
    console.warn = orig;
  }
});

test("N-E3: nightly skipped status is persisted when nothing is pending", async function () {
  const { sql, invoice } = await soldInvoice();
  await sql("UPDATE public.service_settings SET company_email = $2 WHERE tenant_id = $1::uuid", [
    D_IDS.tenant,
    "ap@maplegrove.example",
  ]);
  await sql("UPDATE public.service_invoices SET external_ref = $2 WHERE id=$1::uuid", [invoice.id, "ERP-1"]);
  const sent: ServiceMailSend[] = [];
  configuredMailer(sent);
  const result = await emailPendingErpInvoicesForTenant(D_IDS.tenant, "2026-11-27");
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "none_pending");
  assert.equal(sent.length, 0);
  const row = (
    await sql("SELECT status, sent_at FROM public.service_notifications WHERE template=$1 AND tenant_id=$2::uuid", [
      ERP_NIGHTLY_TEMPLATE,
      D_IDS.tenant,
    ])
  )[0];
  assert.equal(row.status, "skipped");
  assert.equal(row.sent_at, null);
});

test("per-tenant invoice email throttle is 409 at the cap", async function () {
  const { sql, invoice } = await soldInvoice();
  for (let i = 0; i < 10; i++) {
    await sql(
      "INSERT INTO public.service_notifications (tenant_id, channel, template, to_address, status)\n VALUES ($1::uuid, 'email', $2, $3, 'sent')",
      [D_IDS.tenant, INVOICE_EMAIL_TEMPLATE, "n" + i + "@example.com"]
    );
  }
  await assert.rejects(
    function () {
      return emailInvoiceCsv(D_IDS.tenant, invoice.id, "billing@example.com");
    },
    function (err: unknown) {
      return errStatus(err) === 409 && err instanceof Error && /Too many invoice emails/.test(err.message);
    }
  );
});
