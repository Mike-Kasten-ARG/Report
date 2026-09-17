-- public.tenants is owned by neondb_owner. The app role (authenticator) is SELECT-only
-- until this GRANT runs. Login/tenant pick never reads nte_*; it only lists this table.
--
-- As neondb_owner:
GRANT SELECT, INSERT, UPDATE ON public.tenants TO authenticator;
