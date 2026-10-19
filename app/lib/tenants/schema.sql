-- public.tenants is owned by neondb_owner. The app role (authenticator) is SELECT-only
-- until this GRANT runs. Login/tenant pick never reads nte_*; it only lists this table.
--
-- Soft-delete (hotfix/delete-tenant): run this as neondb_owner on steep-mode / neondb
-- BEFORE deploy. The app does not ALTER tenants and does not apply this at runtime.
-- Do NOT run against prod from the app or this PR. Never ALTER NTE_*.
--
-- As neondb_owner:
GRANT SELECT, INSERT, UPDATE ON public.tenants TO authenticator;

ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS tenants_deleted_at_idx
  ON public.tenants (deleted_at)
  WHERE deleted_at IS NOT NULL;
