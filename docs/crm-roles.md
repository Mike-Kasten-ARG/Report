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
