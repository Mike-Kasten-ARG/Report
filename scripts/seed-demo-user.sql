-- Shareable customer-demo login for Ask Mike (askmike.tools).
-- Run as neondb_owner on BI DATABASE_URL (steep-mode / neondb).
-- Do NOT run against CRM_DATABASE_URL. Do NOT ALTER nte_*.
--
-- Creates / updates username Demo with password AskMike123.
-- Overlay: Mike's Supply House (same mapper as Master Demo Mode).
-- App session flag is forceDemo. Optional users.is_demo maps to it.
-- Username Demo alone is enough if the column is missing.
--
-- After this script: https://askmike.tools  →  Demo / AskMike123
-- Do not put these credentials on public legal pages.
--
-- Rotate password later (owner, same session):
--   UPDATE public.users
--   SET password_hash = crypt('NEW_PASSWORD', gen_salt('bf'))
--   WHERE LOWER(TRIM(username)) = 'demo';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT FALSE;

INSERT INTO public.users (username, password_hash, is_master, is_demo, active)
SELECT 'Demo', crypt('AskMike123', gen_salt('bf')), FALSE, TRUE, TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM public.users WHERE LOWER(TRIM(username)) = 'demo'
);

UPDATE public.users
SET
  username = 'Demo',
  password_hash = crypt('AskMike123', gen_salt('bf')),
  is_master = FALSE,
  is_demo = TRUE,
  active = TRUE
WHERE LOWER(TRIM(username)) = 'demo';

-- Y&B membership (admin = typical demo tabs; null tab grants = all grantable).
INSERT INTO public.memberships (user_id, tenant_id, role)
SELECT u.id, t.id, 'admin'
FROM public.users u
INNER JOIN public.tenants t ON LOWER(TRIM(t.company_tag)) = 'yb' AND t.active IS TRUE
WHERE LOWER(TRIM(u.username)) = 'demo'
  AND NOT EXISTS (
    SELECT 1
    FROM public.memberships m
    WHERE m.user_id = u.id AND m.tenant_id = t.id
  );

-- CRM book: manager + slsman='*' → full tenant (not Auth.js Master).
INSERT INTO public.crm_user_salesman (user_id, tenant_id, slsman, role)
SELECT u.id, t.id, '*', 'manager'
FROM public.users u
INNER JOIN public.tenants t ON LOWER(TRIM(t.company_tag)) = 'yb' AND t.active IS TRUE
WHERE LOWER(TRIM(u.username)) = 'demo'
  AND NOT EXISTS (
    SELECT 1
    FROM public.crm_user_salesman r
    WHERE r.user_id = u.id AND r.tenant_id = t.id AND r.slsman = '*'
  );

-- Product entitlements stay tenant-level. The app sets forceDemo users to
-- BI + CRM + Collections so YB can remain BI-only for everyone else.
