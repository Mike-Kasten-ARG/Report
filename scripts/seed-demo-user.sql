-- Shareable customer-demo login for Ask Mike (askmike.tools).
-- Run as neondb_owner on BI DATABASE_URL (steep-mode / neondb).
-- Do NOT run against CRM_DATABASE_URL. Do NOT ALTER nte_*.
--
-- Creates / updates username `demo` with password DemoMike2026!
-- Overlay: Mike's Supply House (same mapper as Master Demo Mode).
-- The app also treats username `demo` as forced-demo if is_demo is missing.
--
-- After this script: https://askmike.tools  →  demo / DemoMike2026!
-- Do not put these credentials on public legal pages.

-- Optional flag column. App maps it when present; username `demo` is enough without it.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT FALSE;

INSERT INTO public.users (username, password_hash, is_master, is_demo, active)
SELECT 'demo', crypt('DemoMike2026!', gen_salt('bf')), FALSE, TRUE, TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM public.users WHERE LOWER(TRIM(username)) = 'demo'
);

UPDATE public.users
SET
  password_hash = crypt('DemoMike2026!', gen_salt('bf')),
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
-- Table is LIVE. Do not CREATE. Skip if the table is missing.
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

-- Product entitlements stay tenant-level. The app forces BI+CRM+Collections
-- for this user so YB can remain BI-only for everyone else.
