-- Custom Brief columns on existing morning_brief_settings.
-- Request paths probe these columns and fail soft if they are missing.
-- App role must not ALTER public; Big Dog / database owner applies this pack once.
-- New columns inherit existing table GRANTs (SELECT, INSERT, UPDATE).

ALTER TABLE public.morning_brief_settings
  ADD COLUMN IF NOT EXISTS custom_brief_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.morning_brief_settings
  ADD COLUMN IF NOT EXISTS custom_brief_prompt_ids jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.morning_brief_settings
  ADD COLUMN IF NOT EXISTS custom_brief_user_id text;
