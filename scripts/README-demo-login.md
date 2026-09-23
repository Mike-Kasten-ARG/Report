# Internal: rotate the shareable Demo login

**Internal ops only (CPO / Mike).** Not a public legal, marketing, or unauthenticated page. Do **not** copy these credentials onto `/privacy`, `/terms`, `/legal/*`, or login chrome.

| Field | Locked value |
|-------|----------------|
| Username | `Demo` |
| Password | `AskMike123` |
| URL | https://askmike.tools |
| Session flag | `forceDemo=true` (DB `users.force_demo`) |
| Auth.js master | no |
| Membership | `readonly` (explore) |
| Products | BI + CRM + Collections (session `forceDemo`, not tenant-wide flags) |
| CRM book | `manager` + `slsman='*'` |

## Seed / reset

Owner SQL (Neon `neondb_owner` on BI `DATABASE_URL`): [`seed-demo-user.sql`](./seed-demo-user.sql)

App-role node seed (bcrypt, same Auth.js hash path):

```bash
# default password AskMike123
node scripts/seed-demo-login.mjs
# or: npm run seed-demo-login
```

Does **not** `ALTER` `NTE_*`. Does not create a second user or a second auth system.

## Rotate the password

1. Tell CPO / Mike the new password via ops / 1Password / Vercel env. Not public pages.
2. Preferred — env + node seed (does not print the password):

```bash
DEMO_PASSWORD='<new-password>' node scripts/seed-demo-login.mjs
```

3. Or owner SQL, without touching warehouse tables:

```sql
UPDATE public.users
SET password_hash = crypt('NEW_PASSWORD', gen_salt('bf')),
    active = TRUE,
    is_master = FALSE,
    force_demo = TRUE
WHERE LOWER(TRIM(username)) = 'demo';
```

4. Optional: Ask Mike Admin → User Master password reset for `Demo`, then update the ops secret so the next seed does not snap back to `AskMike123`.

Username `Demo` is also treated as forced-demo if `force_demo` is missing. App flag is `forceDemo` (JWT / session).
