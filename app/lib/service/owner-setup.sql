-- AskMike Service owner pack (A / PR 1). Covers every service_* table for parts A, B, C and D.
--
-- WHERE: Ask Mike BI DATABASE_URL only (Neon steep-mode-39006779, db neondb).
--        Never CRM_DATABASE_URL (that is the Hermes Neon). Nothing here touches Hermes.
-- WHO:   Applied by hand as neondb_owner by Mike, or by someone Mike names, with Mike's
--        explicit go-ahead. Committing this file applies nothing. The app never runs it.
-- RULES: CREATE ... IF NOT EXISTS + GRANT only. No ALTER of existing tables, never nte_*,
--        no RLS (matches Collections; RLS without policies would hide rows from authenticator).
--        Safe to re-run.
--
-- Tenant key is public.tenants.id (uuid) on every table. Filter with
-- uuidTenantSql(alias, param) from app/lib/auth/sessionTenant.ts.
-- Money numeric(12,2), hours numeric(6,2). Soft delete via deleted_at where users delete.
--
-- Entitlement: public.service_tenant_access (one row per tenant). tenant_product_access is
-- NOT altered. While AskMike Service ships hidden (Masters only) the app does not read it.
--
-- At request time the app only probes (SELECT 1 FROM public.service_jobs LIMIT 0 etc.,
-- see app/lib/service/db.ts) and shows a "Setup needed" page while tables are missing.
--
-- Replace authenticator below if the DATABASE_URL user is a different role:
--   SELECT current_user;  -- when connected as the app URL

GRANT USAGE ON SCHEMA public TO authenticator;

-- Product entitlement (keeps tenant_product_access untouched; see note below)
CREATE TABLE IF NOT EXISTS public.service_tenant_access (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT FALSE,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_settings (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id),
  company_name text, company_phone text, company_email text, company_address text, logo_url text,
  labor_rate numeric(10,2) NOT NULL DEFAULT 145,      -- billed $/h
  labor_cost numeric(10,2) NOT NULL DEFAULT 52,       -- burdened $/h
  tax_rate numeric(6,4) NOT NULL DEFAULT 0.07,        -- applied to materials only (prototype rule)
  target_margin numeric(5,4) NOT NULL DEFAULT 0.50,
  finance_apr numeric(6,4) DEFAULT 0.0999, finance_term_months int DEFAULT 60,
  day_start_hour numeric(4,2) NOT NULL DEFAULT 7, day_end_hour numeric(4,2) NOT NULL DEFAULT 19,
  timezone text NOT NULL DEFAULT 'America/New_York',
  estimate_terms text, invoice_terms text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Per-tenant human-readable numbering (Job #1042, EST-3101, INV-5518)
CREATE TABLE IF NOT EXISTS public.service_sequences (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  kind text NOT NULL CHECK (kind IN ('job','estimate','invoice','customer')),
  next_value bigint NOT NULL,
  PRIMARY KEY (tenant_id, kind)
);   -- app does UPDATE … SET next_value = next_value + 1 RETURNING next_value - 1

-- People
CREATE TABLE IF NOT EXISTS public.service_technicians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  user_id uuid NULL,                 -- public.users.id when the tech logs in (My Day)
  name text NOT NULL, initials text, trade text,   -- prototype "role": Lead HVAC, Plumber, Install crew…
  service_role text NOT NULL DEFAULT 'technician' CHECK (service_role IN ('technician','advisor','dispatcher','office','manager')),
  color_hue int, phone text, email text,
  active boolean NOT NULL DEFAULT TRUE, sort_order int NOT NULL DEFAULT 0,
  external_ref text,                 -- ServiceTitan id on import
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_technicians_user_uq ON public.service_technicians (tenant_id, user_id) WHERE user_id IS NOT NULL;

-- Customers / locations / equipment
CREATE TABLE IF NOT EXISTS public.service_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  number bigint,                     -- from service_sequences('customer')
  name text NOT NULL,
  customer_type text NOT NULL DEFAULT 'Residential' CHECK (customer_type IN ('Residential','Commercial')),
  phone text, email text, billing_address text, billing_city text, billing_state text, billing_zip text,
  customer_since int, notes text, do_not_service boolean NOT NULL DEFAULT FALSE,
  external_ref text, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS service_customers_tenant_name_idx ON public.service_customers (tenant_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS service_customers_number_uq ON public.service_customers (tenant_id, number) WHERE number IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS service_customers_ext_uq ON public.service_customers (tenant_id, external_ref) WHERE external_ref IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.service_contacts (            -- v1.1 UI; table now so import has a home
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id uuid NOT NULL REFERENCES public.service_customers(id),
  name text, role text, phone text, email text, sms_opt_in boolean NOT NULL DEFAULT FALSE, is_primary boolean NOT NULL DEFAULT FALSE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id uuid NOT NULL REFERENCES public.service_customers(id),
  label text NOT NULL DEFAULT 'Home',      -- Sanctuary / Parsonage / Main office…
  address text NOT NULL, city text, state text, zip text, lat numeric(9,6), lng numeric(9,6),
  access_notes text, is_primary boolean NOT NULL DEFAULT FALSE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS service_locations_cust_idx ON public.service_locations (tenant_id, customer_id);

-- Pricebook
CREATE TABLE IF NOT EXISTS public.service_parts (               -- prototype "components"
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  sku text NOT NULL, name text NOT NULL,
  category text NOT NULL DEFAULT 'Other',  -- Cooling/Heating/Electrical/Plumbing/Refrigerant/Other
  unit text NULL CHECK (unit IS NULL OR unit IN ('lb')),  -- NULL = each; 'lb' = labor flat, not × qty
  cost numeric(12,2) NOT NULL DEFAULT 0, price numeric(12,2) NOT NULL DEFAULT 0,
  labor_hours numeric(6,2) NOT NULL DEFAULT 0, warranty_months int NOT NULL DEFAULT 12,
  active boolean NOT NULL DEFAULT TRUE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_parts_sku_uq ON public.service_parts (tenant_id, upper(sku)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.service_services (            -- labor/fee items: diagnostic, permit, haul-away, tune-up
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  sku text NOT NULL, name text NOT NULL,
  cost numeric(12,2) NOT NULL DEFAULT 0, price numeric(12,2) NOT NULL DEFAULT 0, labor_hours numeric(6,2) NOT NULL DEFAULT 0,
  is_membership boolean NOT NULL DEFAULT FALSE, active boolean NOT NULL DEFAULT TRUE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_services_sku_uq ON public.service_services (tenant_id, upper(sku)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.service_equipment_models (    -- prototype "products"
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  sku text NOT NULL, brand text, name text NOT NULL, category text,
  cost numeric(12,2) NOT NULL DEFAULT 0, price numeric(12,2) NOT NULL DEFAULT 0,
  install_hours numeric(6,2) NOT NULL DEFAULT 0, warranty_text text,
  active boolean NOT NULL DEFAULT TRUE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_models_sku_uq ON public.service_equipment_models (tenant_id, upper(sku)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.service_model_bom (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  model_id uuid NOT NULL REFERENCES public.service_equipment_models(id) ON DELETE CASCADE,
  part_id uuid NOT NULL REFERENCES public.service_parts(id),
  qty numeric(8,2) NOT NULL DEFAULT 1, sort_order int NOT NULL DEFAULT 0,
  PRIMARY KEY (model_id, part_id)
);

CREATE TABLE IF NOT EXISTS public.service_installed_equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  location_id uuid NOT NULL REFERENCES public.service_locations(id),
  model_id uuid NULL REFERENCES public.service_equipment_models(id),   -- NULL when imported model is unknown
  description text,                  -- free text fallback (ST import)
  install_year int, serial text, where_installed text, warranty_expires date, notes text, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS service_equipment_loc_idx ON public.service_installed_equipment (tenant_id, location_id);

-- Jobs
CREATE TABLE IF NOT EXISTS public.service_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  number bigint NOT NULL,            -- "Job #1042"
  customer_id uuid NOT NULL REFERENCES public.service_customers(id),
  location_id uuid NOT NULL REFERENCES public.service_locations(id),
  job_type text NOT NULL DEFAULT 'Repair' CHECK (job_type IN ('Repair','Maintenance','Estimate','Install')),
  priority text NOT NULL DEFAULT 'Normal' CHECK (priority IN ('Normal','High','Urgent')),
  summary text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'unassigned' CHECK (status IN ('unassigned','scheduled','dispatched','working','done','invoiced','canceled')),
  technician_id uuid NULL REFERENCES public.service_technicians(id),  -- primary tech (prototype = 1 tech/job)
  scheduled_start timestamptz NULL,  -- prototype used a decimal hour on one day; real dates here
  duration_hours numeric(5,2) NOT NULL DEFAULT 2 CONSTRAINT service_jobs_duration_hours_range_chk CHECK (duration_hours > 0 AND duration_hours <= 24),
  arrival_window_minutes int NULL,
  membership_id uuid NULL,           -- v1.1
  booked_by text, source text,       -- v1.1 campaign/lead source
  completed_at timestamptz, canceled_reason text, external_ref text, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_jobs_number_uq ON public.service_jobs (tenant_id, number);
CREATE INDEX IF NOT EXISTS service_jobs_board_idx ON public.service_jobs (tenant_id, scheduled_start);
CREATE INDEX IF NOT EXISTS service_jobs_status_idx ON public.service_jobs (tenant_id, status);

CREATE TABLE IF NOT EXISTS public.service_job_events (           -- status/assignment history + tech timestamps
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  job_id uuid NOT NULL REFERENCES public.service_jobs(id),
  event text NOT NULL,               -- status:dispatched | status:working | assign | reschedule | note
  from_value text, to_value text, note text, actor text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_job_events_job_idx ON public.service_job_events (tenant_id, job_id, created_at);

CREATE TABLE IF NOT EXISTS public.service_job_attachments (      -- v1.1 photos; table now
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  job_id uuid NOT NULL REFERENCES public.service_jobs(id),
  blob_url text NOT NULL, kind text, caption text, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

-- Estimates (good / better / best options)
CREATE TABLE IF NOT EXISTS public.service_estimates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  number bigint NOT NULL,            -- "EST-3101"
  job_id uuid NOT NULL REFERENCES public.service_jobs(id),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','presented','sold','declined')),
  sold_option_id uuid NULL,
  signed_by text, signed_at timestamptz, signature_ip text, declined_at timestamptz,
  presented_at timestamptz, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_estimates_number_uq ON public.service_estimates (tenant_id, number);

CREATE TABLE IF NOT EXISTS public.service_estimate_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  estimate_id uuid NOT NULL REFERENCES public.service_estimates(id) ON DELETE CASCADE,
  name text NOT NULL, discount_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 50),
  sort_order int NOT NULL DEFAULT 0,
  -- snapshot of computed totals at present/sell time (prototype recomputed live — see risks)
  snap_subtotal numeric(12,2), snap_discount numeric(12,2), snap_tax numeric(12,2), snap_total numeric(12,2),
  snap_cost numeric(12,2), snap_hours numeric(8,2), snapped_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_estimate_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  option_id uuid NOT NULL REFERENCES public.service_estimate_options(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('assembly','part','service')),
  model_id uuid NULL REFERENCES public.service_equipment_models(id),            -- assembly
  installed_equipment_id uuid NULL REFERENCES public.service_installed_equipment(id),
  mode text NULL CHECK (mode IS NULL OR mode IN ('full','repair')),             -- assembly
  part_id uuid NULL REFERENCES public.service_parts(id),                         -- part
  service_id uuid NULL REFERENCES public.service_services(id),                   -- service
  qty numeric(8,2) NOT NULL DEFAULT 1,
  sort_order int NOT NULL DEFAULT 0,
  -- price snapshot (filled when presented/sold)
  snap_title text, snap_detail jsonb, snap_price numeric(12,2), snap_cost numeric(12,2), snap_materials numeric(12,2), snap_hours numeric(8,2),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_estimate_line_parts (  -- assembly repair selections: {partKey: qty}
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  line_id uuid NOT NULL REFERENCES public.service_estimate_lines(id) ON DELETE CASCADE,
  part_id uuid NOT NULL REFERENCES public.service_parts(id),
  qty numeric(8,2) NOT NULL CHECK (qty > 0),
  PRIMARY KEY (line_id, part_id)
);

-- Invoices + payments
CREATE TABLE IF NOT EXISTS public.service_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  number bigint NOT NULL,            -- "INV-5518"
  job_id uuid NULL REFERENCES public.service_jobs(id),
  customer_id uuid NOT NULL REFERENCES public.service_customers(id),
  location_id uuid NULL REFERENCES public.service_locations(id),
  estimate_id uuid NULL REFERENCES public.service_estimates(id), option_name text,
  invoice_date date NOT NULL DEFAULT CURRENT_DATE, due_date date,
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('draft','unpaid','partial','paid','void')),
  subtotal numeric(12,2) NOT NULL DEFAULT 0, taxable numeric(12,2) NOT NULL DEFAULT 0,
  tax_rate numeric(6,4) NOT NULL, tax numeric(12,2) NOT NULL DEFAULT 0, total numeric(12,2) NOT NULL DEFAULT 0,
  paid_total numeric(12,2) NOT NULL DEFAULT 0, paid_on date,
  external_ref text, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_invoices_number_uq ON public.service_invoices (tenant_id, number);
CREATE INDEX IF NOT EXISTS service_invoices_cust_idx ON public.service_invoices (tenant_id, customer_id, status);

CREATE TABLE IF NOT EXISTS public.service_invoice_lines (        -- frozen snapshot (prototype Tt())
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  invoice_id uuid NOT NULL REFERENCES public.service_invoices(id) ON DELETE CASCADE,
  description text NOT NULL, qty numeric(8,2) NOT NULL DEFAULT 1,
  amount numeric(12,2) NOT NULL, taxable numeric(12,2) NOT NULL DEFAULT 0, sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.service_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  invoice_id uuid NOT NULL REFERENCES public.service_invoices(id),
  amount numeric(12,2) NOT NULL CHECK (amount <> 0),        -- negative = refund
  method text NOT NULL CHECK (method IN ('cash','check','card','ach','financing','other')),
  reference text, received_on date NOT NULL DEFAULT CURRENT_DATE,
  processor text NULL, processor_ref text NULL,              -- v1.1 Stripe etc.
  created_by text, created_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz
);

-- Memberships / maintenance agreements (v1.1 UI; tables now so ST import can land them)
CREATE TABLE IF NOT EXISTS public.service_membership_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  name text NOT NULL,                -- "Comfort Club"
  price numeric(12,2) NOT NULL, billing_interval text NOT NULL DEFAULT 'year' CHECK (billing_interval IN ('month','year')),
  visits_per_term int NOT NULL DEFAULT 2, discount_pct numeric(5,2) NOT NULL DEFAULT 0, service_id uuid NULL REFERENCES public.service_services(id),
  active boolean NOT NULL DEFAULT TRUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.service_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  customer_id uuid NOT NULL REFERENCES public.service_customers(id),
  location_id uuid NULL REFERENCES public.service_locations(id),
  plan_id uuid NULL REFERENCES public.service_membership_plans(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','canceled')),
  starts_on date NOT NULL, ends_on date, auto_renew boolean NOT NULL DEFAULT TRUE,
  external_ref text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_memberships_cust_idx ON public.service_memberships (tenant_id, customer_id, status);
-- prototype customer.member boolean = EXISTS(active membership)

-- Import ledger (ServiceTitan CSV)
CREATE TABLE IF NOT EXISTS public.service_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  entity text NOT NULL,              -- customers | locations | equipment | pricebook_parts | pricebook_services | equipment_models | jobs | invoices | technicians | memberships
  filename text, row_count int, inserted int, updated int, skipped int, errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview','committed','failed')),
  created_by text, created_at timestamptz NOT NULL DEFAULT now(), committed_at timestamptz
);

-- Notifications ledger (v1.1; dry-run first, like collection_letter_sends)
CREATE TABLE IF NOT EXISTS public.service_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  job_id uuid NULL, estimate_id uuid NULL, invoice_id uuid NULL,
  channel text NOT NULL CHECK (channel IN ('email','sms')), template text NOT NULL,
  to_address text NOT NULL, status text NOT NULL DEFAULT 'dry_run', error text,
  created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz
);

-- Lookup indexes (A, PR 1). Plain CREATE INDEX IF NOT EXISTS; no ALTER.
CREATE INDEX IF NOT EXISTS service_job_attachments_job_idx ON public.service_job_attachments (tenant_id, job_id);
CREATE INDEX IF NOT EXISTS service_estimates_job_idx ON public.service_estimates (tenant_id, job_id);
CREATE INDEX IF NOT EXISTS service_estimates_status_idx ON public.service_estimates (tenant_id, status);
CREATE INDEX IF NOT EXISTS service_estimate_options_est_idx ON public.service_estimate_options (tenant_id, estimate_id);
CREATE INDEX IF NOT EXISTS service_estimate_lines_opt_idx ON public.service_estimate_lines (tenant_id, option_id);
CREATE INDEX IF NOT EXISTS service_invoices_job_idx ON public.service_invoices (tenant_id, job_id);
CREATE INDEX IF NOT EXISTS service_invoices_date_idx ON public.service_invoices (tenant_id, invoice_date);
CREATE INDEX IF NOT EXISTS service_invoice_lines_inv_idx ON public.service_invoice_lines (tenant_id, invoice_id);
CREATE INDEX IF NOT EXISTS service_payments_inv_idx ON public.service_payments (tenant_id, invoice_id);
CREATE INDEX IF NOT EXISTS service_import_batches_tenant_idx ON public.service_import_batches (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS service_notifications_tenant_idx ON public.service_notifications (tenant_id, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.service_tenant_access, public.service_settings, public.service_sequences, public.service_technicians,
  public.service_customers, public.service_contacts, public.service_locations, public.service_parts, public.service_services,
  public.service_equipment_models, public.service_model_bom, public.service_installed_equipment, public.service_jobs,
  public.service_job_events, public.service_job_attachments, public.service_estimates, public.service_estimate_options,
  public.service_estimate_lines, public.service_estimate_line_parts, public.service_invoices, public.service_invoice_lines,
  public.service_payments, public.service_membership_plans, public.service_memberships, public.service_import_batches,
  public.service_notifications
TO authenticator;
