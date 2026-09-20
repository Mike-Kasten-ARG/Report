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
| `public.nte_quotes_h` | GRANT only — do not CREATE | `SELECT` |
| `public.nte_quotes_d` | GRANT only — do not CREATE | `SELECT` |
| `public.nte_quotes_converted` | GRANT only — do not CREATE | `SELECT` |
| `public.nte_so_h` | GRANT only — do not CREATE | `SELECT` |
| `public.nte_so_d` | GRANT only — do not CREATE | `SELECT` |
| `public.crm_opportunities` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE` |
| `public.crm_quotes` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE` |
| `public.crm_activities` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE` |
| `public.crm_audit_events` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT` |
| `public.crm_prospects` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE` |
| `public.crm_geo_cache` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE` |

`CREATE TABLE IF NOT EXISTS` is a no-op when the Hermes table already exists. **GRANT is the likely remaining queue.**

Tenant-facing `/crm/audit` reads and inserts `public.crm_audit_events` only. Won / Lost are app-emitted `event_type` values (`opportunity.won`, `opportunity.lost`) — no extra table or column. No owner DDL beyond the GRANT above.

Recommended SQL: run `app/lib/crm/schema.sql` in full on CRM_DATABASE_URL.

## CRM #2 follow-ups (additive on `crm_*` only)

App never CREATE/ALTER at request time. Never ALTER `NTE_*` / Inform masters. Never ADD COLUMN to `NTE_*`.

Owner pack already includes:

- `ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS account_cust_num text`
- `ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS follow_up_at timestamptz`
- `ALTER TABLE public.crm_opportunities ADD COLUMN IF NOT EXISTS next_action text`
- `ALTER TABLE public.crm_opportunities ADD COLUMN IF NOT EXISTS next_action_due date`
- `crm_activities_follow_up_idx` on `(tenant_id, follow_up_at)` where `follow_up_at IS NOT NULL` — Today overdue / due today / upcoming (`America/New_York`)
- `crm_activities_account_idx` on `(tenant_id, account_cust_num, created_at DESC)` — Account activity list
- `crm_activities_opportunity_idx` on `(tenant_id, opportunity_id, created_at DESC)` where `opportunity_id IS NOT NULL` — Opp activity list
- `crm_opportunities_next_action_due_idx` on `(tenant_id, next_action_due)` where `next_action_due IS NOT NULL`

Follow-ups only (`call` / `email` / `note`). Do not add pay-split columns.

## Email + calendar capture (additive on `crm_*` only)

App never CREATE/ALTER at request time. Never ALTER `NTE_*`. Capture writes `public.crm_activities` with `source=email|meeting` plus external ids. OAuth tokens live on `public.crm_mailbox_connections`.

Owner pack already includes:

- `ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS source text`
- `ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS external_id text`
- `ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS provider text`
- `ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS thread_id text`
- `ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS occurred_at timestamptz`
- `public.crm_mailbox_connections` `CREATE TABLE IF NOT EXISTS` + GRANT `SELECT, INSERT, UPDATE, DELETE`
- `crm_activities_external_uidx` on `(tenant_id, provider, external_id)` where both are present
- `crm_mailbox_connections_user_provider_uidx` on `(tenant_id, user_id, provider)`

Env (optional until a mailbox is connected): `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET`, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, optional `CRM_CAPTURE_REDIRECT_URL`. Callback is `/api/crm/integrations/callback`. Cron: `GET /api/cron/crm-capture-sync` with `CRON_SECRET`.

## Contact email / phone / job title (WebAppData only)

Do **not** ADD COLUMN to `nte_contacts`. Do **not** put this table on `CRM_DATABASE_URL`.

Owner SQL: [`app/lib/crm/contactOverrides.sql`](../app/lib/crm/contactOverrides.sql) on **BI** `DATABASE_URL`.

| Object | Action | Privileges |
| --- | --- | --- |
| `public.crm_contact_overrides` | `CREATE TABLE IF NOT EXISTS` + GRANT | `SELECT, INSERT, UPDATE, DELETE` |

Reads prefer a non-null override column, else Inform / `nte_contacts`. Hygiene (`contact_type`, `is_primary_email`, `dont_send_mass_mail`) still PATCHes existing `nte_contacts` columns.
