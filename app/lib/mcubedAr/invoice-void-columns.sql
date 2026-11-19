-- Additive void audit columns for existing public.mcubed_ar_invoices.
-- CREATE TABLE IF NOT EXISTS in schema.sql is a no-op once the table exists.
-- Apply by hand as the database owner (neondb_owner). See README.md.
-- The app process must not run this file. Never ALTER warehouse extracts or existing non-mcubed_ar tables.

ALTER TABLE public.mcubed_ar_invoices
  ADD COLUMN IF NOT EXISTS void_reason text;
ALTER TABLE public.mcubed_ar_invoices
  ADD COLUMN IF NOT EXISTS voided_by text;
ALTER TABLE public.mcubed_ar_invoices
  ADD COLUMN IF NOT EXISTS voided_at timestamptz;
