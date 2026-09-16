-- Tenant-facing CRM audit / create log on CRM_DATABASE_URL (Hermes).
-- The app also CREATE TABLE IF NOT EXISTS at runtime (see audit.ts).
-- Distinct from BI public.audit_events on DATABASE_URL.

CREATE TABLE IF NOT EXISTS public.crm_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  actor_label text,
  event_type text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  entity_href text,
  summary text NOT NULL
);

CREATE INDEX IF NOT EXISTS crm_audit_events_tenant_created_idx
  ON public.crm_audit_events (tenant_id, created_at DESC);
