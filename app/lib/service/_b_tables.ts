/**
 * Stream B test DDL only. Production owner pack is A's owner-setup.sql.
 * Safe to apply on PGlite. Does not ALTER nte_* or touch Hermes.
 */

export const SERVICE_B_TEST_DDL = `
CREATE SCHEMA IF NOT EXISTS public;

CREATE TABLE IF NOT EXISTS public.tenants (
  id uuid PRIMARY KEY,
  name text
);

CREATE TABLE IF NOT EXISTS public.service_settings (
  tenant_id uuid PRIMARY KEY,
  company_name text, company_phone text, company_email text, company_address text, logo_url text,
  labor_rate numeric(10,2) NOT NULL DEFAULT 145,
  labor_cost numeric(10,2) NOT NULL DEFAULT 52,
  tax_rate numeric(6,4) NOT NULL DEFAULT 0.07,
  target_margin numeric(5,4) NOT NULL DEFAULT 0.50,
  finance_apr numeric(6,4) DEFAULT 0.0999, finance_term_months int DEFAULT 60,
  day_start_hour numeric(4,2) NOT NULL DEFAULT 7, day_end_hour numeric(4,2) NOT NULL DEFAULT 19,
  timezone text NOT NULL DEFAULT 'America/New_York',
  estimate_terms text, invoice_terms text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_sequences (
  tenant_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('job','estimate','invoice','customer')),
  next_value bigint NOT NULL,
  PRIMARY KEY (tenant_id, kind)
);

CREATE TABLE IF NOT EXISTS public.service_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  number bigint,
  name text NOT NULL,
  customer_type text NOT NULL DEFAULT 'Residential' CHECK (customer_type IN ('Residential','Commercial')),
  phone text, email text, billing_address text, billing_city text, billing_state text, billing_zip text,
  customer_since int, notes text, do_not_service boolean NOT NULL DEFAULT FALSE,
  external_ref text, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS service_customers_tenant_name_idx ON public.service_customers (tenant_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS service_customers_ext_uq ON public.service_customers (tenant_id, external_ref) WHERE external_ref IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.service_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  name text, role text, phone text, email text, sms_opt_in boolean NOT NULL DEFAULT FALSE, is_primary boolean NOT NULL DEFAULT FALSE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  label text NOT NULL DEFAULT 'Home',
  address text NOT NULL, city text, state text, zip text, lat numeric(9,6), lng numeric(9,6),
  access_notes text, is_primary boolean NOT NULL DEFAULT FALSE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS service_locations_cust_idx ON public.service_locations (tenant_id, customer_id);

CREATE TABLE IF NOT EXISTS public.service_parts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  sku text NOT NULL, name text NOT NULL,
  category text NOT NULL DEFAULT 'Other',
  unit text NULL CHECK (unit IS NULL OR unit IN ('lb')),
  cost numeric(12,2) NOT NULL DEFAULT 0, price numeric(12,2) NOT NULL DEFAULT 0,
  labor_hours numeric(6,2) NOT NULL DEFAULT 0, warranty_months int NOT NULL DEFAULT 12,
  active boolean NOT NULL DEFAULT TRUE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_parts_sku_uq ON public.service_parts (tenant_id, upper(sku)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.service_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  sku text NOT NULL, name text NOT NULL,
  cost numeric(12,2) NOT NULL DEFAULT 0, price numeric(12,2) NOT NULL DEFAULT 0, labor_hours numeric(6,2) NOT NULL DEFAULT 0,
  is_membership boolean NOT NULL DEFAULT FALSE, active boolean NOT NULL DEFAULT TRUE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_services_sku_uq ON public.service_services (tenant_id, upper(sku)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.service_equipment_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  sku text NOT NULL, brand text, name text NOT NULL, category text,
  cost numeric(12,2) NOT NULL DEFAULT 0, price numeric(12,2) NOT NULL DEFAULT 0,
  install_hours numeric(6,2) NOT NULL DEFAULT 0, warranty_text text,
  active boolean NOT NULL DEFAULT TRUE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS service_models_sku_uq ON public.service_equipment_models (tenant_id, upper(sku)) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.service_model_bom (
  tenant_id uuid NOT NULL,
  model_id uuid NOT NULL,
  part_id uuid NOT NULL,
  qty numeric(8,2) NOT NULL DEFAULT 1, sort_order int NOT NULL DEFAULT 0,
  PRIMARY KEY (model_id, part_id)
);

CREATE TABLE IF NOT EXISTS public.service_installed_equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  location_id uuid NOT NULL,
  model_id uuid NULL,
  description text,
  install_year int, serial text, where_installed text, warranty_expires date, notes text, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS service_equipment_loc_idx ON public.service_installed_equipment (tenant_id, location_id);

CREATE TABLE IF NOT EXISTS public.service_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  number bigint NOT NULL,
  customer_id uuid NOT NULL,
  location_id uuid NOT NULL,
  job_type text NOT NULL DEFAULT 'Repair',
  priority text NOT NULL DEFAULT 'Normal',
  summary text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'unassigned',
  technician_id uuid NULL,
  scheduled_start timestamptz NULL,
  duration_hours numeric(5,2) NOT NULL DEFAULT 2,
  installed_equipment_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_estimates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  number bigint NOT NULL,
  job_id uuid NOT NULL,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_estimate_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  estimate_id uuid NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_estimate_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  option_id uuid NOT NULL,
  kind text NOT NULL,
  model_id uuid NULL,
  installed_equipment_id uuid NULL,
  part_id uuid NULL,
  service_id uuid NULL,
  qty numeric(8,2) NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.service_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  number bigint NOT NULL,
  job_id uuid NULL,
  customer_id uuid NOT NULL,
  location_id uuid NULL,
  invoice_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'unpaid',
  total numeric(12,2) NOT NULL DEFAULT 0,
  paid_total numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  location_id uuid NULL,
  plan_id uuid NULL,
  status text NOT NULL DEFAULT 'active',
  starts_on date NOT NULL DEFAULT CURRENT_DATE,
  ends_on date,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  entity text NOT NULL,
  filename text, row_count int, inserted int, updated int, skipped int, errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview','committed','failed')),
  created_by text, created_at timestamptz NOT NULL DEFAULT now(), committed_at timestamptz
);
`;
