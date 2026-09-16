-- Collections letter type master: editable templates used by assign + PDF.
-- Seed Reminder / Past due / Final notice from the #119 hardcoded catalog.
-- Run as the Neon owner, then GRANT SELECT/INSERT/UPDATE to the app role.

CREATE TABLE IF NOT EXISTS public.collection_letter_types (
  id text PRIMARY KEY,
  name text NOT NULL,
  key text NOT NULL UNIQUE,
  subject text NOT NULL DEFAULT '',
  greeting text NOT NULL DEFAULT '',
  paragraphs jsonb NOT NULL DEFAULT '[]'::jsonb,
  closing text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  seeded boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collection_letter_types_active_sort_idx
  ON public.collection_letter_types (active, sort_order, name);

-- Replace authenticator with the role in DATABASE_URL if different.
GRANT SELECT, INSERT, UPDATE ON public.collection_letter_types TO authenticator;
