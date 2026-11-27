/**
 * STREAM D test DDL — copy of SPEC §(b) service_* tables D needs, plus the
 * parent rows estimates/invoices reference. Not owner-setup.sql (Coder 1).
 * Never applied to a real database. PGlite only.
 */

export const SERVICE_D_TEST_DDL = `
CREATE TABLE IF NOT EXISTS public.tenants (
  id uuid PRIMARY KEY,
  name text,
  deleted_at timestamptz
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

CREATE TABLE IF NOT EXISTS public.service_technicians (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  user_id uuid NULL,
  name text NOT NULL, initials text, trade text,
  service_role text NOT NULL DEFAULT 'technician' CHECK (service_role IN ('technician','advisor','dispatcher','office','manager')),
  color_hue int, phone text, email text,
  active boolean NOT NULL DEFAULT TRUE, sort_order int NOT NULL DEFAULT 0,
  external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_customers (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  number bigint,
  name text NOT NULL,
  customer_type text NOT NULL DEFAULT 'Residential',
  phone text, email text, billing_address text, billing_city text, billing_state text, billing_zip text,
  customer_since int, notes text, do_not_service boolean NOT NULL DEFAULT FALSE,
  external_ref text, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_locations (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  label text NOT NULL DEFAULT 'Home',
  address text NOT NULL, city text, state text, zip text, lat numeric(9,6), lng numeric(9,6),
  access_notes text, is_primary boolean NOT NULL DEFAULT FALSE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_parts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  sku text NOT NULL, name text NOT NULL,
  category text NOT NULL DEFAULT 'Other',
  unit text NULL CHECK (unit IS NULL OR unit IN ('lb')),
  cost numeric(12,2) NOT NULL DEFAULT 0, price numeric(12,2) NOT NULL DEFAULT 0,
  labor_hours numeric(6,2) NOT NULL DEFAULT 0, warranty_months int NOT NULL DEFAULT 12,
  active boolean NOT NULL DEFAULT TRUE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_services (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  sku text NOT NULL, name text NOT NULL,
  cost numeric(12,2) NOT NULL DEFAULT 0, price numeric(12,2) NOT NULL DEFAULT 0, labor_hours numeric(6,2) NOT NULL DEFAULT 0,
  is_membership boolean NOT NULL DEFAULT FALSE, active boolean NOT NULL DEFAULT TRUE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_equipment_models (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  sku text NOT NULL, brand text, name text NOT NULL, category text,
  cost numeric(12,2) NOT NULL DEFAULT 0, price numeric(12,2) NOT NULL DEFAULT 0,
  install_hours numeric(6,2) NOT NULL DEFAULT 0, warranty_text text,
  active boolean NOT NULL DEFAULT TRUE, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_model_bom (
  tenant_id uuid NOT NULL,
  model_id uuid NOT NULL,
  part_id uuid NOT NULL,
  qty numeric(8,2) NOT NULL DEFAULT 1, sort_order int NOT NULL DEFAULT 0,
  PRIMARY KEY (model_id, part_id)
);

CREATE TABLE IF NOT EXISTS public.service_installed_equipment (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  location_id uuid NOT NULL,
  model_id uuid NULL,
  description text,
  install_year int, serial text, where_installed text, warranty_expires date, notes text, external_ref text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_jobs (
  id uuid PRIMARY KEY,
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
  arrival_window_minutes int NULL,
  membership_id uuid NULL,
  booked_by text, source text,
  completed_at timestamptz, canceled_reason text, external_ref text, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_estimates (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  number bigint NOT NULL,
  job_id uuid NOT NULL,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','presented','sold','declined')),
  sold_option_id uuid NULL,
  signed_by text, signed_at timestamptz, signature_ip text, declined_at timestamptz,
  presented_at timestamptz, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_estimate_options (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  estimate_id uuid NOT NULL,
  name text NOT NULL, discount_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 50),
  sort_order int NOT NULL DEFAULT 0,
  snap_subtotal numeric(12,2), snap_discount numeric(12,2), snap_tax numeric(12,2), snap_total numeric(12,2),
  snap_cost numeric(12,2), snap_hours numeric(8,2), snapped_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_estimate_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  option_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('assembly','part','service')),
  model_id uuid NULL,
  installed_equipment_id uuid NULL,
  mode text NULL CHECK (mode IS NULL OR mode IN ('full','repair')),
  part_id uuid NULL,
  service_id uuid NULL,
  qty numeric(8,2) NOT NULL DEFAULT 1,
  sort_order int NOT NULL DEFAULT 0,
  snap_title text, snap_detail jsonb, snap_price numeric(12,2), snap_cost numeric(12,2), snap_materials numeric(12,2), snap_hours numeric(8,2),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_estimate_line_parts (
  tenant_id uuid NOT NULL,
  line_id uuid NOT NULL,
  part_id uuid NOT NULL,
  qty numeric(8,2) NOT NULL CHECK (qty > 0),
  PRIMARY KEY (line_id, part_id)
);

CREATE TABLE IF NOT EXISTS public.service_invoices (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  number bigint NOT NULL,
  job_id uuid NULL,
  customer_id uuid NOT NULL,
  location_id uuid NULL,
  estimate_id uuid NULL, option_name text,
  invoice_date date NOT NULL DEFAULT CURRENT_DATE, due_date date,
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('draft','unpaid','partial','paid','void')),
  subtotal numeric(12,2) NOT NULL DEFAULT 0, taxable numeric(12,2) NOT NULL DEFAULT 0,
  tax_rate numeric(6,4) NOT NULL, tax numeric(12,2) NOT NULL DEFAULT 0, total numeric(12,2) NOT NULL DEFAULT 0,
  paid_total numeric(12,2) NOT NULL DEFAULT 0, paid_on date,
  external_ref text, created_by text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.service_invoice_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  description text NOT NULL, qty numeric(8,2) NOT NULL DEFAULT 1,
  amount numeric(12,2) NOT NULL, taxable numeric(12,2) NOT NULL DEFAULT 0, sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.service_payments (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount <> 0),
  method text NOT NULL CHECK (method IN ('cash','check','card','ach','financing','other')),
  reference text, received_on date NOT NULL DEFAULT CURRENT_DATE,
  processor text NULL, processor_ref text NULL,
  created_by text, created_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz
);
`;
