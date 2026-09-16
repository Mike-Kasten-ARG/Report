-- Run as the Neon owner (neondb_owner), then grant the app role.
-- Per-user color scheme for the dark BI shell. Independent of tenant.

CREATE TABLE IF NOT EXISTS public.user_theme_preferences (
  user_id text PRIMARY KEY,
  theme_id text NOT NULL DEFAULT 'classic-teal',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE ON public.user_theme_preferences TO authenticator;
