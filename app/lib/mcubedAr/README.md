# M Cubed internal AR

Additive `mcubed_ar_*` tables for the Ask Mike Admin bank / invoices / templates module. Do not ALTER `NTE_*` or any existing table. The app process must not run this file.

## Apply as the owner role

Run `schema.sql` as `neondb_owner` (Neon SQL editor or `psql` with the owner URL), then leave the app on `authenticator`:

```bash
psql "$OWNER_DATABASE_URL" -v ON_ERROR_STOP=1 -f app/lib/mcubedAr/schema.sql
```

`CREATE TABLE IF NOT EXISTS`, the unique indexes, the counter seed, and the `GRANT`s are idempotent. Re-running is safe. If the login role is not `authenticator`, re-GRANT to that role after the owner apply.
