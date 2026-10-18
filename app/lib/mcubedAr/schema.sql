-- Additive Resend delivery tracking on PR A's mcubed_ar_email_log.
-- Idempotent ALTER only. Apply after PR A creates the log table.

ALTER TABLE public.mcubed_ar_email_log
  ADD COLUMN IF NOT EXISTS delivery_status text;

ALTER TABLE public.mcubed_ar_email_log
  ADD COLUMN IF NOT EXISTS delivery_checked_at timestamptz;
