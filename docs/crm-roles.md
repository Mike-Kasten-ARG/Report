# CRM book roles (`crm_user_salesman`)

LIVE on BI `DATABASE_URL` (steep-mode). The app **probes** `SELECT 1 FROM public.crm_user_salesman LIMIT 0` and never CREATE/ALTER.

| Role | Who | Book |
| --- | --- | --- |
| Master / admin | Auth.js `isMaster` **or** `role=master` | All accounts / opps / variance |
| Manager | `role=manager` + Inform codes | That team’s books (`nte_so_h` cust_num + opp owners H / Ct / Sb) |
| Manager | `role=manager` + `slsman='*'` / no codes | All codes / full tenant |
| Salesperson | `role=salesperson` + Inform codes | Assigned accounts (`DISTINCT cust_num FROM nte_so_h WHERE TRIM(slsman) IN (user codes)`) and assigned opportunities (same codes on `owner`) |

`slsman='*'` is a book key, not Master identity. Badge copy follows `isMaster` / `role`, not the wildcard.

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
| Manager | `Manager · full book` or `Manager · H+Ct+Sb` (team codes) |
| Salesperson | `Salesperson · CT+H` (Inform codes, compact) |

Not shown on Ask Mike BI or Collections chrome.

## Manager exceptions (inactivity)

Manager and master only (`role=manager` / master). Salespeople never see the whole-team list.

`GET /api/crm/exceptions/inactivity` reads `crm_user_salesman` (BI) plus `crm_activities` (CRM_DATABASE_URL) and lists mapped **salespeople** with zero activity rows in the current tenant week. The same panel renders on `/crm` (after KPIs) and `/crm/today`.

**Tenant week:** Sunday–Saturday in `America/New_York` — the same timezone CRM Today already uses for due buckets, and the same Sunday start as BI “this week” (`weekSalesWindows`). An activity counts when `created_at` is in `[Sunday 00:00 NY, next Sunday 00:00 NY)`. Authors match `crm_activities.created_by` to `users.username` or `users.id`.

No new `crm_*` table. No `NTE_*` ALTER. No commissions.

## Manager coaching workspace

Manager and master only (`role=manager` / master) — the same gate as inactivity, not login-isMaster alone.

`GET /api/crm/coaching` and `/crm/coaching` reuse book-scoped `crm_opportunities` + `crm_activities` + Today follow-ups. No new table. No quota/target table — coverage is open $ by stage and owner.

**Metrics**

- **Conversion** — Quote-or-Won ÷ all opportunities, Won ÷ all opportunities, Won/Lost MTD. Same funnel as Open Opps.
- **Pipeline coverage** — open $ by Lead/Quote and by owner. No capacity/target object.
- **Stale** — no logged call/email/note in 14 days, or `next_action_due` before today.
- **Follow-up compliance** — on-time (due today + upcoming) ÷ follow-ups with a due date, America/New_York.
- **Leaderboard** — salesperson rows ranked by won $ MTD, then open pipeline. Win rate is closed won ÷ won+lost. Split identity rows roll up to one canonical rep: `crm_user_salesman.user_id` is the durable key (all Inform codes on that user), plus the seeded yb / CT / H cluster on tenant yb (`app/lib/crm/salespersonIdentity.ts`). Edit codes here; do not CREATE a parallel table or dual-write Ask Mike Admin `/admin/users`.

Home shows a Coaching tile and “Coach the book” chip for managers. Header nav stays Home | Accounts | Contacts | Pipeline | Manager Dashboard | Activity | Today | Audit. Coaching is not a header tab.

## Admin UI

Master Settings → **CRM salesman** (`/master-settings/crm-salesman`) lists users and their `crm_user_salesman` rows, then add / edit / remove mappings. Available Inform codes come from `nte_so_h.slsman` (book source), falling back to `nte_invoice_h.slsman` — never invented. If a tenant has zero rows, **Seed master mappings** writes `slsman='*'` / `role=master` for existing master users only.

## What is scoped

- Accounts (`/crm/accounts`, `/api/crm/accounts`) — `inform_customer_id` / `cust_num` / `account_number` in the SO book
- Opportunities + pipeline + dash
- Quotes (via the same customer book)
- Account variance — 404 if the account is outside the book

Account ownership overlay (territories + `crm_account_assignments`) lives on BI and unions into the same book. See [`docs/crm-territories.md`](crm-territories.md). No Hermes product changes.

## Owner chips (CRM UI)

Accounts, Opportunities (+ dash), and Quotes show owner chips from the signed-in book:

| Role | Chips |
| --- | --- |
| Salesperson | Their Inform codes only (example `H`) |
| Manager | Team codes (example `H` `Ct` `Sb`) |
| Admin / Master | `H` `Ct` `Sb` `Unassigned` |

Master / `slsman='*'` is **not** an owner chip. Masters can **View as** Salesperson · H / Ct / Sb, Manager · H+Ct+Sb, or Admin · all (cookie preview; live `crm_user_salesman` is unchanged).

## Verify

1. Master (`is_master` / `role=master`): full tenant accounts / pipeline; badge `Master · all`. `slsman='*'` alone is not Master. Owner chips include H / Ct / Sb / Unassigned — not Master.
2. Manager row (`role=manager` + codes): that team’s accounts / owners; badge `Manager · H+Ct`. `slsman='*'` / no codes: full tenant; badge `Manager · full book` — not Master.
3. Salesperson `CT`: customers on `nte_so_h` with `slsman = CT`, plus opportunities owned `CT`. Unassigned owners are hidden unless the account is in-book. Owner chips do not offer Unassigned.
4. Direct URL to another rep’s account → 404.
5. Variance on an in-book account loads; out-of-book does not.
6. Manager / master: Home and Today show **Manager exceptions** (salespeople with zero `crm_activities` this Sunday–Saturday NY week). Empty copy when everyone logged.
7. Salesperson: no whole-team inactivity list on Home, Today, or `GET /api/crm/exceptions/inactivity` (403).
8. Manager / master: `/crm/coaching` and `GET /api/crm/coaching` load the book-scoped coaching workspace. Salesperson: empty “managers coach the book” copy; API 403.
9. Manager with team codes: coaching leaderboard and coverage stay on those owners — not a Master-only gate.
10. Coaching leaderboard: one `crm_user_salesman` user with CT + H is one row. On tenant yb, owner/login fragments yb / CT / H also roll to one canonical rep (seed in `app/lib/crm/salespersonIdentity.ts`). Edit codes on Master Settings → CRM salesman. Do not add Admin User master chrome.
