-- Additive Resend delivery tracking on PR A's mcubed_ar_email_log.
-- Idempotent ALTER only. A's CREATE already has these columns; these are no-ops.
-- Apply by hand as the database owner (neondb_owner). See README.md.

ALTER TABLE public.mcubed_ar_email_log
  ADD COLUMN IF NOT EXISTS delivery_status text;

ALTER TABLE public.mcubed_ar_email_log
  ADD COLUMN IF NOT EXISTS delivery_checked_at timestamptz;
