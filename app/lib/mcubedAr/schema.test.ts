import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(join(here, "schema.sql"), "utf8");
const readme = readFileSync(join(here, "README.md"), "utf8");
const voidColumns = readFileSync(join(here, "invoice-void-columns.sql"), "utf8");

test("schema.sql is additive mcubed_ar_* only", function () {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.mcubed_ar_ledger/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.mcubed_ar_balance_audit/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.mcubed_ar_payables/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.mcubed_ar_templates/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.mcubed_ar_invoices/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.mcubed_ar_invoice_counter/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.mcubed_ar_email_log/);
  assert.doesNotMatch(schema, /ALTER\s+TABLE/i);
  assert.doesNotMatch(schema, /\bnte_/i);
});

test("schema.sql revokes PUBLIC/anon/authenticated and forbids ledger mutation", function () {
  const tables = [
    "mcubed_ar_ledger",
    "mcubed_ar_balance_audit",
    "mcubed_ar_payables",
    "mcubed_ar_templates",
    "mcubed_ar_invoices",
    "mcubed_ar_invoice_counter",
    "mcubed_ar_email_log",
  ];
  for (let i = 0; i < tables.length; i++) {
    const table = tables[i];
    assert.match(schema, new RegExp("REVOKE ALL ON public\\." + table + " FROM PUBLIC"));
    assert.match(schema, new RegExp("REVOKE ALL ON public\\." + table + " FROM anonymous"));
    assert.match(schema, new RegExp("REVOKE ALL ON public\\." + table + " FROM authenticated"));
  }
  assert.match(schema, /pg_roles WHERE rolname = 'anonymous'/);
  assert.match(schema, /pg_roles WHERE rolname = 'authenticated'/);
  assert.match(schema, /CREATE OR REPLACE FUNCTION public\.mcubed_ar_reject_mutation/);
  assert.match(schema, /RAISE EXCEPTION/);
  assert.match(schema, /DROP TRIGGER IF EXISTS mcubed_ar_ledger_append_only ON public\.mcubed_ar_ledger/);
  assert.match(schema, /DROP TRIGGER IF EXISTS mcubed_ar_balance_audit_append_only ON public\.mcubed_ar_balance_audit/);
  assert.match(schema, /BEFORE UPDATE OR DELETE ON public\.mcubed_ar_ledger/);
  assert.match(schema, /BEFORE UPDATE OR DELETE ON public\.mcubed_ar_balance_audit/);
});

test("schema.sql has CHECK constraints, unique indexes, counter seed, and GRANTs", function () {
  assert.match(schema, /opening[\s\S]*adjustment[\s\S]*payable[\s\S]*payable_void[\s\S]*invoice_paid[\s\S]*invoice_unpaid/);
  assert.match(schema, /amount_cents > 0/);
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS mcubed_ar_invoices_mcbi_number_uidx/);
  assert.match(schema, /customer_key, lower\(external_inv_no\)/);
  assert.match(schema, /WHERE source = 'manual'/);
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS mcubed_ar_invoices_template_period_uidx/);
  assert.match(schema, /\(template_id, period_start\)/);
  assert.match(schema, /00000000-0000-0000-0000-000000000001/);
  assert.match(schema, /INSERT INTO public\.mcubed_ar_invoice_counter/);
  assert.match(schema, /GRANT SELECT, INSERT ON public\.mcubed_ar_ledger TO authenticator/);
  assert.match(schema, /GRANT SELECT, INSERT ON public\.mcubed_ar_balance_audit TO authenticator/);
  assert.doesNotMatch(schema, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.mcubed_ar_ledger/);
  assert.doesNotMatch(schema, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.mcubed_ar_balance_audit/);
  assert.match(schema, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.mcubed_ar_email_log TO authenticator/);
  assert.match(schema, /mcubed_ar_invoices_manual_ck/);
  assert.match(schema, /mcubed_ar_invoices_template_ck/);
  assert.match(schema, /mcubed_ar_invoices_paid_ck/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.mcubed_ar_invoices \([\s\S]*voided_at timestamptz[\s\S]*voided_by text[\s\S]*void_reason text/);
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS mcubed_ar_email_log_invoice_uidx/);
  assert.match(schema, /DEFERRABLE INITIALLY DEFERRED/);
  assert.match(schema, /resumed_at date/);
});

test("email_log keeps send lifecycle status and separate delivery fields", function () {
  assert.match(schema, /status IN \('pending', 'sending', 'sent', 'held', 'failed'\)/);
  assert.match(schema, /delivery_status text/);
  assert.match(schema, /delivery_checked_at timestamptz/);
  assert.match(schema, /delivery_status IN \('delivered', 'bounced', 'complained', 'failed'\)/);
});

test("README documents applying schema.sql as the owner role", function () {
  assert.match(readme, /neondb_owner/);
  assert.match(readme, /schema\.sql/);
  assert.match(readme, /authenticator/);
  assert.match(readme, /invoice-void-columns\.sql/);
});

test("invoice-void-columns.sql is additive IF NOT EXISTS for the owner", function () {
  assert.match(voidColumns, /ALTER TABLE public\.mcubed_ar_invoices\s+ADD COLUMN IF NOT EXISTS void_reason text/);
  assert.match(voidColumns, /ALTER TABLE public\.mcubed_ar_invoices\s+ADD COLUMN IF NOT EXISTS voided_by text/);
  assert.match(voidColumns, /ALTER TABLE public\.mcubed_ar_invoices\s+ADD COLUMN IF NOT EXISTS voided_at timestamptz/);
  assert.match(voidColumns, /neondb_owner/);
  assert.doesNotMatch(voidColumns, /\bnte_/i);
  assert.doesNotMatch(voidColumns, /DROP COLUMN/i);
});

test("README documents send gating at generate time", function () {
  assert.match(readme, /sendGateForEmail/);
  assert.match(readme, /MCUBED_AR_SEND_ALLOWLIST/);
  assert.match(readme, /MCUBED_AR_AUTOSEND/);
  assert.match(readme, /`held` unless/);
  assert.match(readme, /otherwise `pending`/);
  assert.match(readme, /auto_send/);
});

test("every AR admin route calls requireMcubedArAdmin", function () {
  const root = join(here, "../../api/admin/ar");
  function walk(dir: string, out: string[]) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (let i = 0; i < entries.length; i++) {
      const full = join(dir, entries[i].name);
      if (entries[i].isDirectory()) walk(full, out);
      else if (entries[i].name === "route.ts") out.push(full);
    }
    return out;
  }
  const files = walk(root, []);
  assert.ok(files.length >= 12, "expected AR admin routes");
  const bOwned = /\/(send|pdf|run)\/route\.ts$/;
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    assert.match(src, /requireMcubedArAdmin/, files[i] + " must call requireMcubedArAdmin");
    if (bOwned.test(files[i])) continue;
    assert.doesNotMatch(src, /\/send|\/pdf|\/run/, files[i] + " PR A leaves send/pdf/run to PR B");
  }
});
