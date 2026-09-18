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

## What is scoped

- Accounts (`/crm/accounts`, `/api/crm/accounts`) — `inform_customer_id` / `cust_num` / `account_number` in the SO book
- Opportunities + pipeline + dash
- Quotes (via the same customer book)
- Account variance — 404 if the account is outside the book

No commissions. No `crm_account_slsman` cache in this MVP. No Hermes product changes.

## Verify

1. Master (or `slsman='*'`): full tenant accounts / pipeline.
2. Manager row: same as full tenant.
3. Salesperson `CT`: only customers that appear on `nte_so_h` with `slsman = CT`.
4. Direct URL to another rep’s account → 404.
5. Variance on an in-book account loads; out-of-book does not.
