-- CRM #6 / Ask Mike prep seed — CRM_DATABASE_URL only (Hermes).
-- NEVER run against BI DATABASE_URL. NEVER ALTER NTE_*.
--
--   psql "$CRM_DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/crm-yb-inactivity-seed.sql
--
-- Inserts a handful of crm_opportunities + crm_activities (notes) for tenant YB
-- using Inform account_cust_num TEXT (never uuid).
--
-- REQUIRED (exact Inform cust_num TEXT):
--   0004764  Ininsu LLC (H)
--   0006856  SHELBY ELECTRICAL (H)
--   0000137  CONTACT ELECTRIC
--   0007222  QQ SUPPLY / JOE
--   0002628
-- Extra rows also present: 0000238 NET POWER, 0000189, 0004399.
--
-- Idempotent: stable UUIDs + ON CONFLICT (id) DO NOTHING.
-- Notes are dated 14 days ago so they do not count as this tenant week's
-- inactivity activity (created_at). follow_up_at is upcoming for Today.
-- Empty-state UI still works if this script has not been applied.

BEGIN;

-- Tenant YB (app/lib/crm/accountsRoutes.ts CRM_YB_TENANT_ID)
-- 57baba9b-11f3-4fb2-af43-a0354a48421b

INSERT INTO public.crm_opportunities (
  id, tenant_id, nte_customer_id, name, stage, next_action, next_action_due, notes, owner
) VALUES
  (
    'c6e00000-0238-4000-8000-000000000001',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0000238',
    'NET POWER — Ask Mike follow-up',
    'Quote',
    'Call purchasing on open quote',
    (CURRENT_DATE + 2),
    'Seeded for CRM #6 / Ask Mike. account key is Inform cust_num 0000238.',
    'seed:yb-inactivity'
  ),
  (
    'c6e00000-0189-4000-8000-000000000001',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0000189',
    '0000189 — price check',
    'Lead',
    'Email last bid recap',
    (CURRENT_DATE + 3),
    'Seeded for CRM #6 / Ask Mike. Inform cust_num 0000189.',
    'seed:yb-inactivity'
  ),
  (
    'c6e00000-4764-4000-8000-000000000001',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0004764',
    'Ininsu LLC — restock',
    'Proposal',
    'Confirm H-book delivery window',
    (CURRENT_DATE + 1),
    'Seeded for CRM #6 / Ask Mike. Inform cust_num 0004764 (H).',
    'seed:yb-inactivity'
  ),
  (
    'c6e00000-6856-4000-8000-000000000001',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0006856',
    'SHELBY ELECTRICAL — job materials',
    'Quote',
    'Confirm panel schedule with the counter',
    (CURRENT_DATE + 2),
    'Seeded for CRM #6 / Ask Mike. Inform cust_num 0006856 (H).',
    'seed:yb-inactivity'
  ),
  (
    'c6e00000-0137-4000-8000-000000000001',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0000137',
    'CONTACT ELECTRIC — job release',
    'Quote',
    'Ask Mike for last-touch recap',
    (CURRENT_DATE + 4),
    'Seeded for CRM #6 / Ask Mike. Inform cust_num 0000137.',
    'seed:yb-inactivity'
  ),
  (
    'c6e00000-4399-4000-8000-000000000001',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0004399',
    '0004399 — open lines',
    'Lead',
    'Leave a voicemail on the board',
    (CURRENT_DATE + 5),
    'Seeded for CRM #6 / Ask Mike. Inform cust_num 0004399.',
    'seed:yb-inactivity'
  ),
  (
    'c6e00000-2628-4000-8000-000000000001',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0002628',
    '0002628 — Ask Mike follow-up',
    'Lead',
    'Check back next week',
    (CURRENT_DATE + 6),
    'Seeded for CRM #6 / Ask Mike. Inform cust_num 0002628.',
    'seed:yb-inactivity'
  ),
  (
    'c6e00000-7222-4000-8000-000000000001',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0007222',
    'QQ SUPPLY — JOE follow-up',
    'Proposal',
    'Send revised bid to Joe',
    (CURRENT_DATE + 2),
    'Seeded for CRM #6 / Ask Mike. Inform cust_num 0007222.',
    'seed:yb-inactivity'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.crm_activities (
  id, tenant_id, account_cust_num, customer_id, opportunity_id, type, subject, body,
  follow_up_at, created_by, created_at
) VALUES
  (
    'c6e00000-0238-4000-8000-000000000002',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0000238',
    '0000238',
    'c6e00000-0238-4000-8000-000000000001',
    'note',
    'Ask Mike prep — NET POWER',
    'NET POWER (0000238): confirm open quote and next call. Seeded note; created_at is last fortnight so manager inactivity still sees a quiet book this week.',
    ((CURRENT_DATE + 2)::timestamp AT TIME ZONE 'America/New_York'),
    'seed:yb-inactivity',
    now() - interval '14 days'
  ),
  (
    'c6e00000-0189-4000-8000-000000000002',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0000189',
    '0000189',
    'c6e00000-0189-4000-8000-000000000001',
    'note',
    'Ask Mike prep — 0000189',
    'Account 0000189: send last bid recap. Inform cust_num text, not a UUID.',
    ((CURRENT_DATE + 3)::timestamp AT TIME ZONE 'America/New_York'),
    'seed:yb-inactivity',
    now() - interval '14 days'
  ),
  (
    'c6e00000-4764-4000-8000-000000000002',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0004764',
    '0004764',
    'c6e00000-4764-4000-8000-000000000001',
    'note',
    'Ask Mike prep — Ininsu LLC',
    'Ininsu LLC (0004764, H book): restock + delivery window. Historical note for Ask Mike.',
    ((CURRENT_DATE + 1)::timestamp AT TIME ZONE 'America/New_York'),
    'seed:yb-inactivity',
    now() - interval '14 days'
  ),
  (
    'c6e00000-6856-4000-8000-000000000002',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0006856',
    '0006856',
    'c6e00000-6856-4000-8000-000000000001',
    'note',
    'Ask Mike prep — SHELBY ELECTRICAL',
    'SHELBY ELECTRICAL (0006856, H book): job materials + panel schedule. Inform cust_num text, not a UUID.',
    ((CURRENT_DATE + 2)::timestamp AT TIME ZONE 'America/New_York'),
    'seed:yb-inactivity',
    now() - interval '14 days'
  ),
  (
    'c6e00000-0137-4000-8000-000000000002',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0000137',
    '0000137',
    'c6e00000-0137-4000-8000-000000000001',
    'call',
    'Ask Mike prep — CONTACT ELECTRIC',
    'CONTACT ELECTRIC (0000137): job release. Ask Mike for last-touch recap before the call.',
    ((CURRENT_DATE + 4)::timestamp AT TIME ZONE 'America/New_York'),
    'seed:yb-inactivity',
    now() - interval '14 days'
  ),
  (
    'c6e00000-4399-4000-8000-000000000002',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0004399',
    '0004399',
    'c6e00000-4399-4000-8000-000000000001',
    'note',
    'Ask Mike prep — 0004399',
    'Account 0004399: open lines. Voicemail on the board next.',
    ((CURRENT_DATE + 5)::timestamp AT TIME ZONE 'America/New_York'),
    'seed:yb-inactivity',
    now() - interval '14 days'
  ),
  (
    'c6e00000-2628-4000-8000-000000000002',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0002628',
    '0002628',
    'c6e00000-2628-4000-8000-000000000001',
    'note',
    'Ask Mike prep — 0002628',
    'Account 0002628: check back next week. Inform cust_num text, not a UUID.',
    ((CURRENT_DATE + 6)::timestamp AT TIME ZONE 'America/New_York'),
    'seed:yb-inactivity',
    now() - interval '14 days'
  ),
  (
    'c6e00000-7222-4000-8000-000000000002',
    '57baba9b-11f3-4fb2-af43-a0354a48421b',
    '0007222',
    '0007222',
    'c6e00000-7222-4000-8000-000000000001',
    'email',
    'Ask Mike prep — QQ SUPPLY',
    'QQ SUPPLY / JOE (0007222): send revised bid. Inform cust_num text.',
    ((CURRENT_DATE + 2)::timestamp AT TIME ZONE 'America/New_York'),
    'seed:yb-inactivity',
    now() - interval '14 days'
  )
ON CONFLICT (id) DO NOTHING;

COMMIT;
