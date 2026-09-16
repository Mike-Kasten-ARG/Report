-- Ask Mike saved prompts: per-user AND tenant-scoped.
-- Never list or mutate another user's rows. App role needs SELECT/INSERT/UPDATE/DELETE.

CREATE TABLE IF NOT EXISTS public.ask_mike_saved_prompts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  user_id text NOT NULL,
  name text NOT NULL,
  prompt text NOT NULL,
  mode text NOT NULL DEFAULT 'normal',
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ask_mike_saved_prompts_owner_recent_idx
  ON public.ask_mike_saved_prompts (tenant_id, user_id, pinned DESC, last_used_at DESC, updated_at DESC);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ask_mike_saved_prompts TO authenticator;
