# Internal: rotate the shareable Demo login

Not a public legal page. Coders / Mike only.

| Field | Locked value |
|-------|----------------|
| Username | `Demo` |
| Password | `AskMike123` |
| URL | https://askmike.tools |

Seed / reset: [`seed-demo-user.sql`](./seed-demo-user.sql) as `neondb_owner` on BI `DATABASE_URL`.

Rotate the password without touching warehouse tables:

```sql
UPDATE public.users
SET password_hash = crypt('NEW_PASSWORD', gen_salt('bf')),
    active = TRUE,
    is_master = FALSE
WHERE LOWER(TRIM(username)) = 'demo';
```

App flag is `forceDemo` (JWT / session). Optional DB column `users.force_demo` maps to it (`forceDemo: true`). Username `Demo` is also treated as forced-demo if the column is missing.
