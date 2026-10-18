# M Cubed internal AR

Additive `mcubed_ar_*` tables for the Ask Mike Admin bank / invoices / templates module. Do not ALTER `NTE_*` or any existing table. The app process must not run this file.

## Apply as the owner role

Run `schema.sql` as `neondb_owner` (Neon SQL editor or `psql` with the owner URL), then leave the app on `authenticator`:

```bash
psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -f app/lib/mcubedAr/schema.sql
```

`CREATE TABLE IF NOT EXISTS`, the unique indexes, the counter seed, and the `GRANT`s are idempotent. Re-running is safe. If the login role is not `authenticator`, re-GRANT to that role after the owner apply.

`mcubed_ar_ledger` and `mcubed_ar_balance_audit` are append-only (`SELECT, INSERT` only).

## Send gating

When generation inserts `mcubed_ar_email_log` for a template invoice, `status` is:

- `pending` only when `template.auto_send` is true **and** the recipient passes `sendGateForEmail` (allowlist from `MCUBED_AR_SEND_ALLOWLIST`, default `mike@nipseytech.com`)
- `held` otherwise (auto_send off, or the address is not allowlisted)

PR B re-checks `MCUBED_AR_AUTOSEND` + `auto_send` + allowlist at claim time. Generation does not send email. Manual invoices never write an `email_log` row.

Concurrency tests that need a real database use `MCUBED_AR_TEST_DATABASE_URL` (never `DATABASE_URL`). CI without that env skips them.
