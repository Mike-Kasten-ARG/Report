-- Ask Mike Send-to-me log. Additive only. Never ALTER warehouse extracts.
-- Apply as the database owner (neondb_owner). There is no migration runner.
-- The app role (authenticator) must not CREATE TABLE. GRANT SELECT, INSERT, UPDATE only.
-- Stores a hash of the recipient, never the plaintext address. Does not store the transcript.

CREATE TABLE IF NOT EXISTS public.ask_mike_send_log (
  id uuid PRIMARY KEY,
  user_id text NOT NULL,
  tenant_id uuid,
  surface text NOT NULL,
  scope_key text,
  turn_count integer NOT NULL DEFAULT 0,
  -- NULL to_email_hash means no secret was set.
  to_email_hash text,
  resend_id text,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ask_mike_send_log_surface_ck CHECK (surface IN ('bi', 'crm', 'collections')),
  CONSTRAINT ask_mike_send_log_status_ck CHECK (status IN ('sent', 'failed', 'rate_limited', 'reserved'))
);

CREATE INDEX IF NOT EXISTS ask_mike_send_log_user_created_idx
  ON public.ask_mike_send_log (user_id, created_at DESC);

-- Idempotent. NULL to_email_hash means no secret was set.
ALTER TABLE public.ask_mike_send_log ALTER COLUMN to_email_hash DROP NOT NULL;

-- Idempotent status check so a table created before 'reserved' still accepts it.
BEGIN;
ALTER TABLE public.ask_mike_send_log DROP CONSTRAINT IF EXISTS ask_mike_send_log_status_ck;
ALTER TABLE public.ask_mike_send_log ADD CONSTRAINT ask_mike_send_log_status_ck
  CHECK (status IN ('sent', 'failed', 'rate_limited', 'reserved'));
COMMIT;

-- Lock down default grants. Idempotent. Skip missing roles on fresh DBs.
REVOKE ALL ON public.ask_mike_send_log FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN
    REVOKE ALL ON public.ask_mike_send_log FROM anonymous;
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.ask_mike_send_log FROM authenticated;
  END IF;
END
$$;

-- App uses SELECT/INSERT/UPDATE only (no DELETE). Skip if authenticator is missing.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
    GRANT SELECT, INSERT, UPDATE ON public.ask_mike_send_log TO authenticator;
  END IF;
END
$$;
