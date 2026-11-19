-- M Cubed internal AR (UC7). Additive only. Never ALTER warehouse extracts or existing tables.
-- Apply by hand as the database owner (neondb_owner). See README.md.
-- Money is integer cents. Ids are uuid. App role is authenticator.

CREATE TABLE IF NOT EXISTS public.mcubed_ar_ledger (
  id uuid PRIMARY KEY,
  entry_type text NOT NULL,
  amount_cents bigint NOT NULL,
  ref_table text,
  ref_id uuid,
  effective_date date NOT NULL,
  memo text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mcubed_ar_ledger_entry_type_ck CHECK (
    entry_type IN ('opening', 'adjustment', 'payable', 'payable_void', 'invoice_paid', 'invoice_unpaid')
  )
);

CREATE INDEX IF NOT EXISTS mcubed_ar_ledger_effective_idx
  ON public.mcubed_ar_ledger (effective_date, created_at, id);

CREATE INDEX IF NOT EXISTS mcubed_ar_ledger_created_idx
  ON public.mcubed_ar_ledger (created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS public.mcubed_ar_balance_audit (
  id uuid PRIMARY KEY,
  old_cents bigint NOT NULL,
  new_cents bigint NOT NULL,
  delta_cents bigint NOT NULL,
  note text NOT NULL,
  user_id text,
  username text,
  created_at timestamptz NOT NULL DEFAULT now(),
  ledger_id uuid REFERENCES public.mcubed_ar_ledger(id),
  CONSTRAINT mcubed_ar_balance_audit_note_ck CHECK (btrim(note) <> '')
);

CREATE INDEX IF NOT EXISTS mcubed_ar_balance_audit_created_idx
  ON public.mcubed_ar_balance_audit (created_at DESC);

CREATE TABLE IF NOT EXISTS public.mcubed_ar_payables (
  id uuid PRIMARY KEY,
  paid_date date NOT NULL,
  payee text NOT NULL,
  amount_cents bigint NOT NULL,
  memo text,
  voided_at timestamptz,
  voided_by text,
  void_reason text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mcubed_ar_payables_amount_ck CHECK (amount_cents > 0),
  CONSTRAINT mcubed_ar_payables_payee_ck CHECK (btrim(payee) <> '')
);

CREATE INDEX IF NOT EXISTS mcubed_ar_payables_paid_idx
  ON public.mcubed_ar_payables (paid_date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.mcubed_ar_templates (
  id uuid PRIMARY KEY,
  tenant_id uuid REFERENCES public.tenants(id),
  customer_name text NOT NULL,
  cycle text NOT NULL,
  amount_cents bigint NOT NULL,
  recipient_email text NOT NULL,
  start_date date NOT NULL,
  anchor_day integer NOT NULL,
  auto_send boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  paused_at timestamptz,
  resumed_at date,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mcubed_ar_templates_cycle_ck CHECK (cycle IN ('monthly', 'quarterly')),
  CONSTRAINT mcubed_ar_templates_amount_ck CHECK (amount_cents > 0),
  CONSTRAINT mcubed_ar_templates_name_ck CHECK (btrim(customer_name) <> ''),
  CONSTRAINT mcubed_ar_templates_email_ck CHECK (btrim(recipient_email) <> ''),
  CONSTRAINT mcubed_ar_templates_anchor_ck CHECK (anchor_day BETWEEN 1 AND 31)
);

CREATE INDEX IF NOT EXISTS mcubed_ar_templates_active_idx
  ON public.mcubed_ar_templates (active, start_date);

CREATE TABLE IF NOT EXISTS public.mcubed_ar_invoices (
  id uuid PRIMARY KEY,
  source text NOT NULL,
  tenant_id uuid REFERENCES public.tenants(id),
  customer_name text NOT NULL,
  customer_key text NOT NULL,
  mcbi_number text,
  external_inv_no text,
  amount_cents bigint NOT NULL,
  invoice_date date NOT NULL,
  period_start date,
  period_end date,
  template_id uuid REFERENCES public.mcubed_ar_templates(id),
  status text NOT NULL DEFAULT 'open',
  paid_date date,
  paid_ledger_id uuid REFERENCES public.mcubed_ar_ledger(id) DEFERRABLE INITIALLY DEFERRED,
  voided_at timestamptz,
  voided_by text,
  void_reason text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mcubed_ar_invoices_source_ck CHECK (source IN ('manual', 'template')),
  CONSTRAINT mcubed_ar_invoices_status_ck CHECK (status IN ('open', 'paid', 'void')),
  CONSTRAINT mcubed_ar_invoices_amount_ck CHECK (amount_cents > 0),
  CONSTRAINT mcubed_ar_invoices_name_ck CHECK (btrim(customer_name) <> ''),
  CONSTRAINT mcubed_ar_invoices_customer_key_ck CHECK (btrim(customer_key) <> ''),
  CONSTRAINT mcubed_ar_invoices_manual_ck CHECK (
    source <> 'manual' OR (external_inv_no IS NOT NULL AND btrim(external_inv_no) <> '')
  ),
  CONSTRAINT mcubed_ar_invoices_template_ck CHECK (
    source <> 'template' OR (
      template_id IS NOT NULL
      AND mcbi_number IS NOT NULL
      AND period_start IS NOT NULL
      AND period_end IS NOT NULL
    )
  ),
  CONSTRAINT mcubed_ar_invoices_paid_ck CHECK (
    status <> 'paid' OR (paid_date IS NOT NULL AND paid_ledger_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS mcubed_ar_invoices_mcbi_number_uidx
  ON public.mcubed_ar_invoices (mcbi_number);

CREATE UNIQUE INDEX IF NOT EXISTS mcubed_ar_invoices_manual_ext_uidx
  ON public.mcubed_ar_invoices (customer_key, lower(external_inv_no))
  WHERE source = 'manual';

CREATE UNIQUE INDEX IF NOT EXISTS mcubed_ar_invoices_template_period_uidx
  ON public.mcubed_ar_invoices (template_id, period_start);

CREATE INDEX IF NOT EXISTS mcubed_ar_invoices_status_idx
  ON public.mcubed_ar_invoices (status, invoice_date DESC);

CREATE TABLE IF NOT EXISTS public.mcubed_ar_invoice_counter (
  id uuid PRIMARY KEY,
  next_no integer NOT NULL,
  CONSTRAINT mcubed_ar_invoice_counter_next_ck CHECK (next_no >= 1)
);

INSERT INTO public.mcubed_ar_invoice_counter (id, next_no)
VALUES ('00000000-0000-0000-0000-000000000001'::uuid, 1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.mcubed_ar_email_log (
  id uuid PRIMARY KEY,
  invoice_id uuid NOT NULL REFERENCES public.mcubed_ar_invoices(id),
  to_email text NOT NULL,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  resend_id text,
  error text,
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  delivery_status text,
  delivery_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mcubed_ar_email_log_status_ck CHECK (
    status IN ('pending', 'sending', 'sent', 'held', 'failed')
  ),
  CONSTRAINT mcubed_ar_email_log_delivery_ck CHECK (
    delivery_status IS NULL
    OR delivery_status IN ('delivered', 'bounced', 'complained', 'failed')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS mcubed_ar_email_log_idempotency_uidx
  ON public.mcubed_ar_email_log (idempotency_key);

CREATE UNIQUE INDEX IF NOT EXISTS mcubed_ar_email_log_invoice_uidx
  ON public.mcubed_ar_email_log (invoice_id);

GRANT SELECT, INSERT ON public.mcubed_ar_ledger TO authenticator;
GRANT SELECT, INSERT ON public.mcubed_ar_balance_audit TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mcubed_ar_payables TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mcubed_ar_templates TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mcubed_ar_invoices TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mcubed_ar_invoice_counter TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mcubed_ar_email_log TO authenticator;

REVOKE ALL ON public.mcubed_ar_ledger FROM PUBLIC;
REVOKE ALL ON public.mcubed_ar_balance_audit FROM PUBLIC;
REVOKE ALL ON public.mcubed_ar_payables FROM PUBLIC;
REVOKE ALL ON public.mcubed_ar_templates FROM PUBLIC;
REVOKE ALL ON public.mcubed_ar_invoices FROM PUBLIC;
REVOKE ALL ON public.mcubed_ar_invoice_counter FROM PUBLIC;
REVOKE ALL ON public.mcubed_ar_email_log FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN
    REVOKE ALL ON public.mcubed_ar_ledger FROM anonymous;
    REVOKE ALL ON public.mcubed_ar_balance_audit FROM anonymous;
    REVOKE ALL ON public.mcubed_ar_payables FROM anonymous;
    REVOKE ALL ON public.mcubed_ar_templates FROM anonymous;
    REVOKE ALL ON public.mcubed_ar_invoices FROM anonymous;
    REVOKE ALL ON public.mcubed_ar_invoice_counter FROM anonymous;
    REVOKE ALL ON public.mcubed_ar_email_log FROM anonymous;
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.mcubed_ar_ledger FROM authenticated;
    REVOKE ALL ON public.mcubed_ar_balance_audit FROM authenticated;
    REVOKE ALL ON public.mcubed_ar_payables FROM authenticated;
    REVOKE ALL ON public.mcubed_ar_templates FROM authenticated;
    REVOKE ALL ON public.mcubed_ar_invoices FROM authenticated;
    REVOKE ALL ON public.mcubed_ar_invoice_counter FROM authenticated;
    REVOKE ALL ON public.mcubed_ar_email_log FROM authenticated;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.mcubed_ar_reject_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed (append-only)', TG_OP, TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS mcubed_ar_ledger_append_only ON public.mcubed_ar_ledger;
CREATE TRIGGER mcubed_ar_ledger_append_only
  BEFORE UPDATE OR DELETE ON public.mcubed_ar_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.mcubed_ar_reject_mutation();

DROP TRIGGER IF EXISTS mcubed_ar_balance_audit_append_only ON public.mcubed_ar_balance_audit;
CREATE TRIGGER mcubed_ar_balance_audit_append_only
  BEFORE UPDATE OR DELETE ON public.mcubed_ar_balance_audit
  FOR EACH ROW
  EXECUTE FUNCTION public.mcubed_ar_reject_mutation();
