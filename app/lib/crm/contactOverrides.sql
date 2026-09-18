-- CRM contact email / phone / job-title overrides.
-- BI DATABASE_URL only (WebAppData). Do NOT run against CRM_DATABASE_URL.
-- Never ALTER NTE_* / Inform masters. App probes first, then CREATE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS public.crm_contact_overrides (
  tenant_id text NOT NULL,
  contact_id text NOT NULL,
  email text,
  phone text,
  title text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  PRIMARY KEY (tenant_id, contact_id)
);

CREATE INDEX IF NOT EXISTS crm_contact_overrides_contact_idx
  ON public.crm_contact_overrides (contact_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.crm_contact_overrides TO authenticator;
