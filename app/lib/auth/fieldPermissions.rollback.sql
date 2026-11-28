-- Rollback for public.membership_field_permissions. Safe to re-run.

REVOKE SELECT, INSERT, UPDATE, DELETE ON public.membership_field_permissions FROM authenticator;
DROP TABLE IF EXISTS public.membership_field_permissions;
