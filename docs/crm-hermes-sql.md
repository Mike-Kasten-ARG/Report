# CRM Hermes SQL queue (Coder 5 pack)

Database: **CRM_DATABASE_URL** only. Never BI `DATABASE_URL`.

Canonical script: `app/lib/crm/schema.sql`. Run as table owner. Replace `authenticator` with the CRM_DATABASE_URL role if different.

App-side: CRM request handlers probe `SELECT 1 FROM <table> LIMIT 0` and **never CREATE**. Permission / missing-relation errors become `TODO(backend)` + HTTP 503.

## Remaining owner work

| Object | Action | Privileges |
| --- | --- | --- |
| `public` schema | GRANT if missing | `USAGE` (CREATE already granted to authenticator; app still will not CREATE) |
| `public.nte_customer` | GRANT only — do not CREATE | `SELECT` |
| `public.nte_contacts` | GRANT only — do not CREATE | `SELECT, INSERT, UPDATE` |
| `public.crm_opportunities` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE` |
| `public.crm_quotes` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE` |
| `public.crm_activities` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE` |
| `public.crm_audit_events` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT` |
| `public.crm_prospects` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE` |

`CREATE TABLE IF NOT EXISTS` is a no-op when the Hermes table already exists. **GRANT is the likely remaining queue.**

Recommended SQL: run `app/lib/crm/schema.sql` in full on CRM_DATABASE_URL.
