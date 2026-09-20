-- CRM owner pack for CRM_DATABASE_URL only (Hermes Neon).
-- Do NOT run against BI DATABASE_URL.
--
-- App never CREATE/ALTER/GRANTs at request time. Probe SELECT 1 … LIMIT 0 first.
-- CREATE TABLE IF NOT EXISTS is a no-op when Hermes already applied the table.
-- GRANT is the usual remaining work for the CRM_DATABASE_URL role.
--
-- Role: replace authenticator with the user in CRM_DATABASE_URL if different.
-- Hermes already granted USAGE, CREATE ON SCHEMA public to authenticator;
-- USAGE is still required for DML. Repeat GRANT USAGE is idempotent.

GRANT USAGE ON SCHEMA public TO authenticator;

-- ---------------------------------------------------------------------------
-- Inform / NTE masters — GRANT only. Do not CREATE from this app.
-- ---------------------------------------------------------------------------
GRANT SELECT ON TABLE public.nte_customer TO authenticator;
GRANT SELECT, INSERT, UPDATE ON TABLE public.nte_contacts TO authenticator;
-- Quote → order truth (Inform warehouse). GRANT only — do not CREATE / ALTER.
-- Ignore empty uuid quotes_header / quotes_converted / quotes_detail.
GRANT SELECT ON TABLE public.nte_quotes_h TO authenticator;
GRANT SELECT ON TABLE public.nte_quotes_d TO authenticator;
GRANT SELECT ON TABLE public.nte_quotes_converted TO authenticator;
GRANT SELECT ON TABLE public.nte_so_h TO authenticator;
GRANT SELECT ON TABLE public.nte_so_d TO authenticator;
-- CIM: Hermes REVOKE SELECT (password_hash) after table GRANT. App must not SELECT */RETURNING *.

-- ---------------------------------------------------------------------------
-- App CRM tables — CREATE only if missing, then GRANT DML.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid,
  nte_customer_id text,
  contact_id text,
  name text,
  stage text NOT NULL DEFAULT 'Lead',
  amount numeric,
  expected_close_date date,
  probability numeric,
  owner text,
  created_by text,
  created_by_id text,
  notes text,
  lost_reason text,
  next_action text,
  next_action_due date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.crm_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid,
  opportunity_id text,
  nte_customer_id text,
  quote_number text,
  name text,
  amount numeric,
  status text,
  valid_until date,
  notes text,
  created_by text,
  created_by_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.crm_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  customer_id text,
  account_cust_num text,
  contact_id text,
  opportunity_id text,
  type text NOT NULL,
  subject text,
  body text NOT NULL,
  follow_up_at timestamptz,
  source text,
  external_id text,
  provider text,
  thread_id text,
  occurred_at timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.crm_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  actor_label text,
  actor_user_id text,
  actor_text text,
  event_type text NOT NULL,
  entity_type text,
  entity_id text,
  entity_href text,
  summary text,
  metadata jsonb
);

CREATE TABLE IF NOT EXISTS public.crm_prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_name text NOT NULL,
  contact_name text,
  email text,
  phone text,
  notes text,
  status text,
  opportunity_id text,
  converted_nte_customer_id text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Geocode cache for CRM Near me. Do not ALTER nte_customer / nte_contacts.
-- App probes this table and skips writes when it is missing.
CREATE TABLE IF NOT EXISTS public.crm_geo_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id text,
  contact_id text,
  address_key text NOT NULL,
  lat double precision,
  lng double precision,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_geo_cache_address_key_uidx
  ON public.crm_geo_cache (address_key);
CREATE INDEX IF NOT EXISTS crm_geo_cache_customer_idx
  ON public.crm_geo_cache (customer_id)
  WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_geo_cache_contact_idx
  ON public.crm_geo_cache (contact_id)
  WHERE contact_id IS NOT NULL;

-- CRM #2 follow-ups / next action. Additive on crm_* only.
-- Hard rule: do not add commission columns. Not a CRM object.
-- CREATE TABLE IF NOT EXISTS does not add columns to an existing table.
-- Never ALTER NTE_* / Inform masters.
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS account_cust_num text;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS follow_up_at timestamptz;
ALTER TABLE public.crm_opportunities ADD COLUMN IF NOT EXISTS next_action text;
ALTER TABLE public.crm_opportunities ADD COLUMN IF NOT EXISTS next_action_due date;
-- Actor attribution for /crm/audit derived fallback. CRM tables only — never NTE_*.
ALTER TABLE public.crm_opportunities ADD COLUMN IF NOT EXISTS created_by text;
ALTER TABLE public.crm_opportunities ADD COLUMN IF NOT EXISTS created_by_id text;
ALTER TABLE public.crm_quotes ADD COLUMN IF NOT EXISTS created_by text;
ALTER TABLE public.crm_quotes ADD COLUMN IF NOT EXISTS created_by_id text;
ALTER TABLE public.crm_prospects ADD COLUMN IF NOT EXISTS created_by_id text;

-- Email + calendar capture. Additive on crm_* only. source=email|meeting + external ids.
-- Do not ALTER NTE_*. Do not add commission columns.
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS external_id text;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS thread_id text;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS occurred_at timestamptz;

CREATE TABLE IF NOT EXISTS public.crm_mailbox_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  user_id text NOT NULL,
  provider text NOT NULL,
  mailbox_email text,
  scopes text,
  access_token text,
  refresh_token text,
  token_expires_at timestamptz,
  status text NOT NULL DEFAULT 'connected',
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS crm_activities_follow_up_idx
  ON public.crm_activities (tenant_id, follow_up_at)
  WHERE follow_up_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_activities_account_idx
  ON public.crm_activities (tenant_id, account_cust_num, created_at DESC);
CREATE INDEX IF NOT EXISTS crm_activities_opportunity_idx
  ON public.crm_activities (tenant_id, opportunity_id, created_at DESC)
  WHERE opportunity_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_opportunities_next_action_due_idx
  ON public.crm_opportunities (tenant_id, next_action_due)
  WHERE next_action_due IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_activities_external_uidx
  ON public.crm_activities (tenant_id, provider, external_id)
  WHERE provider IS NOT NULL AND external_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_mailbox_connections_user_provider_uidx
  ON public.crm_mailbox_connections (tenant_id, user_id, provider);
CREATE INDEX IF NOT EXISTS crm_mailbox_connections_status_idx
  ON public.crm_mailbox_connections (tenant_id, status);

GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_opportunities TO authenticator;
GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_quotes TO authenticator;
GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_activities TO authenticator;
GRANT SELECT, INSERT ON TABLE public.crm_audit_events TO authenticator;
GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_prospects TO authenticator;
GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_geo_cache TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.crm_mailbox_connections TO authenticator;
