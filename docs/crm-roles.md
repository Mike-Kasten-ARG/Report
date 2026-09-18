# CRM book roles (`crm_user_salesman`)

LIVE on BI `DATABASE_URL` (steep-mode). The app **probes** `SELECT 1 FROM public.crm_user_salesman LIMIT 0` and never CREATE/ALTER.

| Role | Who | Book |
| --- | --- | --- |
| Master | Auth.js `isMaster` **or** `slsman='*'` **or** `role=master` | All accounts / opps / variance |
| Manager | `role=manager` | All codes / full tenant |
| Salesperson | `role=salesperson` + Inform codes | `DISTINCT cust_num FROM nte_so_h WHERE TRIM(slsman) IN (user codes)` |

`users` and `nte_customer` have **no** slsman. Identity is `users.id`. Codes live on `nte_so_h.slsman` (CT, DMB, GL, …).

## Seed a salesperson

```sql
INSERT INTO public.crm_user_salesman (user_id, tenant_id, slsman, role)
VALUES ('<users.id>', '<tenants.id>', 'CT', 'salesperson');
```

Master is already seeded `slsman='*'` for tenants yb + mg.

## Chrome badge

Ask Mike CRM chrome (`/crm` and nested routes) shows the signed-in book mode at the top of the shared header. Copy comes from the same `resolveCrmPageContext` / `crm_user_salesman` scope as live lists:

| Role | Badge |
| --- | --- |
| Master | `Master · all` |
| Manager | `Manager · full book` |
| Salesperson | `Salesperson · CT+H` (Inform codes, compact) |

Not shown on Ask Mike BI or Collections chrome.

## Manager exceptions (inactivity)

Manager and **master** (`role=manager` / master / Auth.js `isMaster`). Master must work even when no manager-role user is signed in. Salespeople never see the whole-team list.

`GET /api/crm/exceptions/inactivity` lists mapped **salesperson slsman rows** with zero `crm_activities` on their Inform book this tenant week. YB CT and H currently share `user_id` `bb082dd1…` and still list separately because books differ — do not collapse by `user_id` or `created_by` (a lone tenant activity this week may not sit on those books).

**Join (primary):** `nte_so_h.slsman` → `DISTINCT cust_num` → `crm_activities.account_cust_num` (Inform **text**, never UUID). Do not use `created_by` as the primary join.

**Tenant week:** Monday–Sunday in `America/New_York` — Postgres `date_trunc('week', now() AT TIME ZONE 'America/New_York')`. An activity counts when `created_at` is in `[Monday 00:00 NY, next Monday 00:00 NY)` and `account_cust_num` is Inform text (UUID leftovers are skipped). Same timezone as CRM Today due buckets; BI “this week” remains Sunday-start and is not this list.

B2B / Hermes acceptance (do not hardcode in the app): YB CT book = 1 cust / 0 week notes → inactive; H book = 97 custs / 0 week notes → inactive; same `user_id` listed **per slsman**. Master `slsman=*` is silent. Payload exposes `bookCustomerCount` per slsman for that check.

**`account_cust_num`:** writers persist Inform `cust_num` via `informCustNumText` (prefer `inform_customer_id` / `account_number`). Heal leftover UUID rows with `scripts/crm-normalize-account-cust-num.sql` on **CRM_DATABASE_URL** only (UPDATE `crm_*`, never ALTER `NTE_*`).

**Seed hook:** `scripts/crm-yb-inactivity-seed.sql` inserts opps + notes on Inform cust_num TEXT `0000238` (NET POWER), `0000189`, `0004764`, `0000137`, `0004399` (optional `0002628` / `0007222`). Run `psql "$CRM_DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/crm-yb-inactivity-seed.sql`. Notes are dated 14 days back so they do not clear this week’s inactivity list. UI empty-state works if the seed has not been applied.

YB manager demo: username `manager` / `manager@mcubedbi.net` / `user_id` `8db4f441-2717-4dc6-b979-3797e41ad5e2` / `role=manager` / `slsman=*`. Gate is manager **or** master (both must work).

No new `crm_*` table. No `NTE_*` ALTER. No commissions.

## Admin UI

Master Settings → **CRM salesman** (`/master-settings/crm-salesman`) lists users and their `crm_user_salesman` rows, then add / edit / remove mappings. Available Inform codes come from `nte_so_h.slsman` (book source), falling back to `nte_invoice_h.slsman` — never invented. If a tenant has zero rows, **Seed master mappings** writes `slsman='*'` / `role=master` for existing master users only.

## What is scoped

- Accounts (`/crm/accounts`, `/api/crm/accounts`) — `inform_customer_id` / `cust_num` / `account_number` in the SO book
- Opportunities + pipeline + dash
- Quotes (via the same customer book)
- Account variance — 404 if the account is outside the book

No `crm_account_slsman` cache in this MVP. No Hermes product changes.

## Verify

1. Master (or `slsman='*'`): full tenant accounts / pipeline.
2. Manager row: same as full tenant.
3. Salesperson `CT`: only customers that appear on `nte_so_h` with `slsman = CT`.
4. Direct URL to another rep’s account → 404.
5. Variance on an in-book account loads; out-of-book does not.
6. Manager / master: Home and Today show **Manager exceptions** (per-slsman books with zero Inform `account_cust_num` activity this Monday–Sunday NY week). Empty copy when every book logged.
7. Salesperson: no whole-team inactivity list on Home, Today, or `GET /api/crm/exceptions/inactivity` (403).
