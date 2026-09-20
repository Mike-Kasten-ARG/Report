-- Collections letter outbound send ledger (app table — not nte_*).
-- One row per customer pack preview-confirm (dry-run / mock). Never a live Resend send.
-- Run as the Neon owner, then GRANT SELECT/INSERT/UPDATE to the app role.

CREATE TABLE IF NOT EXISTS public.collection_letter_sends (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  company_tag text NOT NULL,
  letter_type_id text NOT NULL,
  customer_id text NOT NULL,
  customer_name text,
  invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  invoice_fingerprint text NOT NULL,
  recipient_email text,
  email_status text,
  email_source text,
  subject text,
  filename text,
  message_text text,
  send_mode text NOT NULL DEFAULT 'mock',
  status text NOT NULL,
  skip_reason text,
  error text,
  provider text NOT NULL DEFAULT 'none',
  provider_message_id text,
  duplicate_of text,
  created_by text,
  created_by_user_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collection_letter_sends_tenant_created_idx
  ON public.collection_letter_sends (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_letter_sends_tenant_customer_idx
  ON public.collection_letter_sends (tenant_id, customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_letter_sends_dup_idx
  ON public.collection_letter_sends (tenant_id, letter_type_id, customer_id, invoice_fingerprint, created_at DESC);

CREATE INDEX IF NOT EXISTS collection_letter_sends_invoice_ids_gin
  ON public.collection_letter_sends USING gin (invoice_ids);

GRANT SELECT, INSERT, UPDATE ON public.collection_letter_sends TO authenticator;
