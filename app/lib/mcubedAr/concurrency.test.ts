/**
 * Real-Postgres races for the UPDATE-as-driver / lock-then-CTE paths.
 * The in-memory harness cannot catch snapshot races. Skip unless
 * MCUBED_AR_TEST_DATABASE_URL is set (never use DATABASE_URL / prod).
 */
import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { neon } from "@neondatabase/serverless";
import { ArHttpError } from "./errors";
import { generateDueInvoices, insertDueTemplateInvoice, readInvoiceCounter } from "./generate";
import { createManualInvoice, markInvoicePaid, undoInvoicePaid } from "./invoices";
import { getBalance, setBalance } from "./ledger";
import { createPayable, voidPayable } from "./payables";
import { setMcubedArSqlForTests, type ArSql } from "./sql";
import { createTemplate } from "./templates";
import type { InvoiceRow } from "./types";

const url = String(process.env.MCUBED_AR_TEST_DATABASE_URL || "").trim();
const actor = { userId: "concurrency-test", username: "concurrency" };

function skipRealDb() {
  return !url;
}

afterEach(function () {
  setMcubedArSqlForTests(null);
});

async function useLiveSql() {
  const sql = neon(url) as unknown as ArSql;
  setMcubedArSqlForTests(sql);
  await sql`SELECT 1 FROM public.mcubed_ar_invoices LIMIT 0`;
  await sql`SELECT 1 FROM public.mcubed_ar_ledger LIMIT 0`;
  return sql;
}

function settledStatuses(results: PromiseSettledResult<unknown>[]): { ok: number; conflict: number } {
  let ok = 0;
  let conflict = 0;
  for (let i = 0; i < results.length; i++) {
    const row = results[i];
    if (row.status === "fulfilled") {
      ok += 1;
      continue;
    }
    const err = row.reason;
    if (err instanceof ArHttpError && (err.status === 409 || err.status === 404)) conflict += 1;
    else throw err;
  }
  return { ok, conflict };
}

test("concurrent markInvoicePaid writes one ledger row", { skip: skipRealDb() }, async function () {
  await useLiveSql();
  const invoice = await createManualInvoice(
    {
      customerName: "Race Pay",
      externalInvNo: "RACE-PAY-" + Date.now(),
      amountCents: 1111,
      invoiceDate: "2026-10-18",
    },
    actor
  );
  const results = await Promise.allSettled([
    markInvoicePaid(invoice.id, { paidDate: "2026-10-18" }, actor),
    markInvoicePaid(invoice.id, { paidDate: "2026-10-18" }, actor),
  ]);
  const counts = settledStatuses(results);
  assert.equal(counts.ok, 1);
  assert.equal(counts.conflict, 1);
  const sql = neon(url);
  const paid = await sql`
    SELECT COUNT(*)::int AS n FROM public.mcubed_ar_ledger
    WHERE entry_type = 'invoice_paid' AND ref_id = ${invoice.id}::uuid
  `;
  assert.equal(Number(paid[0].n), 1);
});

test("concurrent undoInvoicePaid writes one unpaid ledger row", { skip: skipRealDb() }, async function () {
  await useLiveSql();
  const invoice = await createManualInvoice(
    {
      customerName: "Race Undo",
      externalInvNo: "RACE-UNDO-" + Date.now(),
      amountCents: 2222,
      invoiceDate: "2026-10-18",
    },
    actor
  );
  await markInvoicePaid(invoice.id, { paidDate: "2026-10-18" }, actor);
  const results = await Promise.allSettled([undoInvoicePaid(invoice.id, actor), undoInvoicePaid(invoice.id, actor)]);
  const counts = settledStatuses(results);
  assert.equal(counts.ok, 1);
  assert.equal(counts.conflict, 1);
  const sql = neon(url);
  const unpaid = await sql`
    SELECT COUNT(*)::int AS n FROM public.mcubed_ar_ledger
    WHERE entry_type = 'invoice_unpaid' AND ref_id = ${invoice.id}::uuid
  `;
  assert.equal(Number(unpaid[0].n), 1);
});

test("concurrent voidPayable writes one void ledger row", { skip: skipRealDb() }, async function () {
  await useLiveSql();
  const payable = await createPayable(
    { paidDate: "2026-10-18", payee: "Race Void " + Date.now(), amountCents: 333, memo: "race" },
    actor
  );
  const results = await Promise.allSettled([
    voidPayable(payable.id, { reason: "first" }, actor),
    voidPayable(payable.id, { reason: "second" }, actor),
  ]);
  const counts = settledStatuses(results);
  assert.equal(counts.ok, 1);
  assert.equal(counts.conflict, 1);
  const sql = neon(url);
  const voids = await sql`
    SELECT COUNT(*)::int AS n FROM public.mcubed_ar_ledger
    WHERE entry_type = 'payable_void' AND ref_id = ${payable.id}::uuid
  `;
  assert.equal(Number(voids[0].n), 1);
});

test("concurrent template generate claims one MCBI number", { skip: skipRealDb() }, async function () {
  await useLiveSql();
  const template = await createTemplate({
    customerName: "Race Gen " + Date.now(),
    cycle: "monthly",
    amountCents: 4444,
    recipientEmail: "mike@nipseytech.com",
    startDate: "2026-10-18",
    autoSend: false,
    createdBy: actor.userId,
  });
  const before = await readInvoiceCounter();
  const input = {
    templateId: template.id,
    tenantId: template.tenantId,
    customerName: template.customerName,
    customerKey: template.tenantId || template.customerName.trim().toLowerCase(),
    amountCents: template.amountCents,
    recipientEmail: template.recipientEmail,
    invoiceDate: "2026-10-18",
    periodStart: "2026-10-18",
    periodEnd: "2026-11-17",
    autoSend: false,
  };
  const results = await Promise.allSettled([insertDueTemplateInvoice(input), insertDueTemplateInvoice(input)]);
  const created: InvoiceRow[] = [];
  for (let i = 0; i < results.length; i++) {
    if (results[i].status === "fulfilled") {
      const value = (results[i] as PromiseFulfilledResult<InvoiceRow | null>).value;
      if (value) created.push(value);
    } else {
      throw (results[i] as PromiseRejectedResult).reason;
    }
  }
  assert.equal(created.length, 1);
  assert.equal(await readInvoiceCounter(), before + 1);
  const generated = await generateDueInvoices("2026-10-18");
  assert.equal(generated.created.length, 0);
});

test("UPDATE or DELETE on mcubed_ar_ledger throws", { skip: skipRealDb() }, async function () {
  await useLiveSql();
  await setBalance({ newBalanceCents: (await getBalance()) + 1, note: "append-only-guard" }, actor);
  const sql = neon(url);
  const rows = await sql`
    SELECT id FROM public.mcubed_ar_ledger
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `;
  assert.ok(rows[0] && rows[0].id, "expected a ledger row");
  const id = rows[0].id;
  await assert.rejects(function () {
    return sql`UPDATE public.mcubed_ar_ledger SET memo = 'mutated' WHERE id = ${id}::uuid`;
  });
  await assert.rejects(function () {
    return sql`DELETE FROM public.mcubed_ar_ledger WHERE id = ${id}::uuid`;
  });
});

test("concurrent setBalance cannot compute from a stale sum", { skip: skipRealDb() }, async function () {
  await useLiveSql();
  const current = await getBalance();
  const target = current + 777;
  const results = await Promise.allSettled([
    setBalance({ newBalanceCents: target, note: "race-a" }, actor),
    setBalance({ newBalanceCents: target, note: "race-b" }, actor),
  ]);
  for (let i = 0; i < results.length; i++) {
    if (results[i].status === "rejected") throw (results[i] as PromiseRejectedResult).reason;
  }
  assert.equal(await getBalance(), target);
});
