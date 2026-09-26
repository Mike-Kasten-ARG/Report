# Master permission matrix (P0)

Cross-product scrub for [MCubed-BI/WebAppData](https://github.com/MCubed-BI/WebAppData).  
Hermes Lead SQL pack: [`scripts/hermes-lead-permissions.sql`](../scripts/hermes-lead-permissions.sql) — **APPLIED 2026-09-16**.  
This file is the LIVE app/docs lock after #163 / #164 / tenant product access / CRM book roles. **WebAppData only.** No `NTE_*` ALTER. No Hermes B2B / product schema changes. **No commissions in CRM.**

| Pack | Connection | Neon |
|------|------------|------|
| **A** | Vercel `DATABASE_URL` / role `authenticator` | BI: project **`steep-mode-39006779`**, endpoint **`ep-holy-recipe-auab2r7a-pooler`**, db **`neondb`**, owner **`neondb_owner`** |
| **B** | Vercel `CRM_DATABASE_URL` / role `authenticator` | **Separate connection** from Pack A. Same cluster is allowed (different db/role); do not run Pack B on the BI URL. |

**Ping Hermes if `CRM_DATABASE_URL` (or `DATABASE_URL`) role ≠ `authenticator`.** Re-GRANT the actual login role. Do not assume the Vercel user is always `authenticator`.

## Neon target — mismatch CLEARED, pack APPLIED

Hermes Lead confirmed **one cluster** and applied the pack as `neondb_owner`:

| ID | What it is | Status |
|----|------------|--------|
| **`steep-mode-39006779`** | Neon project id (Mike / Big Dog) | **Authoritative. Pack applied here.** |
| **`ep-holy-recipe-auab2r7a-pooler`** | Pooler endpoint on that project | **Same cluster as steep-mode.** |
| **`neondb`** | Database | Applied |
| **`neondb_owner`** | Run-as role | Applied |
| **`authenticator`** | App login role | All checks **true** |

Pack A preflight **raises** if `neon.project_id` is set and is not `steep-mode-39006779`. Re-running the pack is idempotent.

### Applied authenticator checks (Hermes Lead)

1. **BI** — `morning_brief_*`, `mom_snapshots`, `gl_budget*`, `audit_events`, `user_theme_preferences`, `membership_tab_permissions`: DML OK. `morning_brief_send_log_id_seq` USAGE/SELECT OK. Schema CREATE OK. Ask Mike CREATE skipped.
2. **Collections** — exact GRANTs from `owner-setup.sql` applied. **RLS NOT enabled** on `collection_*`.
3. **CRM** — `crm_opportunities` / `crm_quotes` / `crm_activities` / `crm_audit_events` / `crm_prospects` present + full DML. `nte_customer` SELECT only. `nte_contacts` INSERT/UPDATE + SELECT on all columns **EXCEPT `password_hash`** (CIM lockdown). Did **not** CREATE any `nte_*`.

---

## Current LIVE app permissions (rebase lock)

Skip-CREATE PRs **#163** (Collections) and **#164** (CRM probe + 503) are **LIVE**. Later `main` work that this matrix must stay accurate for:

### Tenant product access (`public.tenant_product_access`) — BI `DATABASE_URL`

Canonical owner SQL: [`app/lib/auth/productAccess.sql`](../app/lib/auth/productAccess.sql) (#201 LIVE). App probes `SELECT 1 … LIMIT 0` then CREATE only if missing.

| Who | Products |
|-----|----------|
| Master session (`isMaster`) | Always **BI + CRM + Collections** (override; no row required) |
| Missing row / new tenant | **BI only** (`crm=false`, `collections=false`) |
| YB + MG seed (`company_tag` yb/mg) | **BI only** until a master checks CRM / Collections |
| Master Settings → Tenants | Writes `bi` / `crm` / `collections` flags |

Needed DML: `SELECT, INSERT, UPDATE, DELETE`. Middleware and product home pages (`/`, `/crm`, `/collections`) gate on `canAccessProduct`. This is **not** a Hermes B2B change.

### CRM book roles (`public.crm_user_salesman`) — BI `DATABASE_URL` only

Table is **LIVE**. App **never CREATE/ALTER**. Probe `SELECT 1 FROM public.crm_user_salesman LIMIT 0`. Do **not** run against `CRM_DATABASE_URL`. See [`docs/crm-roles.md`](crm-roles.md) and [`app/lib/auth/crmRoles.sql`](../app/lib/auth/crmRoles.sql).

| Role | Who | Book |
|------|-----|------|
| **master** | Auth.js `isMaster` **or** `role=master` | All accounts / opps / variance |
| **manager** | `role=manager` + Inform codes | That team’s books (no `crm_manager_reps`). `slsman='*'` / no codes = full tenant |
| **salesperson** | `role=salesperson` + Inform codes | Assigned accounts (`nte_so_h.cust_num`) and assigned opportunities (`owner` codes) |

Identity is `users.id`. Codes live on `nte_so_h.slsman`. `users` and `nte_customer` have **no** slsman. Admin: Master Settings → CRM salesman (`/master-settings/crm-salesman`) — INSERT/UPDATE/DELETE only. Needed DML: `SELECT, INSERT, UPDATE, DELETE`. **Do not CREATE** `crm_user_slsman` / `crm_manager_reps`. **No NTE_* ALTER.**

Manager inactivity exceptions (`GET /api/crm/exceptions/inactivity`, Home + Today panel) are a **read-only** query: `crm_user_salesman` + `crm_activities`. Manager/master only. No new table.

Manager coaching (`GET /api/crm/coaching`, `/crm/coaching`) is the same gate: book-scoped reads of `crm_opportunities` + `crm_activities` + `crm_user_salesman`. Leaderboard / coverage roll aliases to one canonical rep (`crm_user_salesman.user_id` + seeded yb/CT/H on tenant yb). No new table. No quota table. No NTE_* ALTER.

### CRM — no commissions

CRM is status + $ only. Not a CRM object:

- No commission / GP% / pay-split columns on `crm_*`
- Quotes UI and Ask Mike CRM never discuss commission
- Follow-ups are `call` / `email` / `note` only

Owner DDL for CRM #2 (`account_cust_num`, `follow_up_at`, `next_action*`) is additive on `crm_*` only. See [`docs/crm-hermes-sql.md`](crm-hermes-sql.md).

Email + calendar capture is additive on the same `crm_activities` row (`source`, `external_id`, `provider`, `thread_id`, `occurred_at`) plus `public.crm_mailbox_connections` for OAuth tokens. No `NTE_*` ALTER. No commissions.

### Collections extras after the 2026-09-16 pack

Still `DATABASE_URL` (not CRM). Probe first; skip CREATE when the table exists. **RLS NOT enabled.**

| table | Needed DML | Owner SQL |
|-------|------------|-----------|
| `collection_customer_logos` | S/I/U/D | `owner-setup.sql` + `customer-logos.sql` |
| `collection_letterhead_settings` | S/I/U/D | `owner-setup.sql` + `letterhead.sql` |
| `collection_exceptions` | S/I/U/D | **APPLIED 2026-09-20** `owner-setup.sql` + `exceptions.sql` |
| `collection_promises.promised_at` / `paid_amount` | S/I/U/D (existing table) | **APPLIED 2026-09-20** owner `ADD COLUMN IF NOT EXISTS` |

These GRANTs live in [`app/lib/collections/owner-setup.sql`](../app/lib/collections/owner-setup.sql). They are **not** Hermes B2B.

### CRM extras after the 2026-09-16 pack (`CRM_DATABASE_URL`)

GRANT-only on Inform masters. App never CREATE/ALTER `nte_*`.

| Object | Privileges | Notes |
|--------|------------|-------|
| `nte_quotes_h` / `nte_quotes_d` / `nte_quotes_converted` | SELECT | Quote → order truth. Ignore empty uuid headers. |
| `nte_so_h` / `nte_so_d` | SELECT | Book + SO detail. Book scope itself reads `nte_so_h` on **BI**. |
| `crm_geo_cache` | S/I/U | Near me cache. Do not ALTER `nte_customer` / `nte_contacts`. |

---

## Remaining ensure* / skip-CREATE app gaps

Owner DML for the 2026-09-16 pack is done. Durable app rule: **probe catalog, skip CREATE when the table exists.** Schema `CREATE` is granted on BI, so leftover `CREATE TABLE IF NOT EXISTS` is only for first-boot missing tables.

| Surface | App skip-CREATE | Status on `main` |
|---------|-----------------|------------------|
| Report Builder `mike_reports*` | Probe first (#159, #161) | **LIVE** |
| Dashboard Builder `mike_dashboards` | Probe first (#161) | **LIVE** |
| Home screen `user_home_dashboards` | Probe first / skip CREATE | Owner SQL `schema.sql` |
| Group default report `user_group_default_report` | Probe first / skip CREATE | Owner SQL `schema.sql` (no FKs; GRANT `authenticator`) |
| Ask Mike saved + schedules | Probe first (#160) | **LIVE** |
| BI core (Morning Brief, MoM, GL budget, audit, theme, tab perms) | Probe first (#162) | **LIVE** |
| Tenant product access `tenant_product_access` | Probe first (#201) | **LIVE** |
| Collections `collection_*` | Probe first; skip CREATE when present | **#163 LIVE** |
| CRM `crm_*` / `nte_*` | Never CREATE; probe + 503 | **#164 LIVE** |
| CRM book `crm_user_salesman` | Never CREATE; probe only | **LIVE** |
| CRM contact overrides `crm_contact_overrides` | Probe first; CREATE IF NOT EXISTS on **BI** | App-owned email / phone / job title |
| CRM territories + assignments | Probe first; CREATE IF NOT EXISTS on **BI** | `crm_territories`, `crm_account_assignments`, `crm_account_assignment_history`. Never ALTER `NTE_*`. |

No further owner DDL is required for the 2026-09-16 pack unless `CRM_DATABASE_URL` is not `authenticator`. Post-pack owner SQL (product access, Collections logos/letterhead, CRM geo / quotes / SO GRANTs, `crm_user_salesman` GRANT) is in the app `*.sql` files above — **GRANT / CREATE IF NOT EXISTS only. No `NTE_*` ALTER. No Hermes product changes.**

---

## Coder findings (slices applied)

| Coder | Scope | Status | Pack |
|-------|--------|--------|------|
| 1 | Report Builder / Dashboard Builder | **Closed + applied.** Tables exist. App skip-CREATE **#161 LIVE**. **GRANT only — no extra DDL.** | A4 |
| 2 | BI core | **Hard hits closed + applied.** DML OK; seq USAGE/SELECT OK; schema CREATE OK. App probe-first **#162 LIVE**. | A2 |
| 3 | CRM (`CRM_DATABASE_URL`) | **Applied (#164 SQL) + #164 LIVE.** crm_* present + DML. Inform GRANT-only. **`password_hash` column exception** on `nte_contacts`. App never CREATE. **Ping Hermes if CRM role ≠ authenticator.** No commissions. | **B** |
| 4 | Collections (`DATABASE_URL`, not CRM) | **Applied (#163 GRANTs) + #163 LIVE.** Exact DML. RLS **not** enabled. Aging `nte_accounting_open_ar` already OK. App probes and skips CREATE when tables exist. | A3 |
| Ask Mike | saved / schedules / send log | **SKIP CREATE (applied).** Exist with DML. Probe-first **#160 LIVE**. | A5 |
| Tenant products | `tenant_product_access` | **#201 LIVE.** Master override; missing row = BI only. | App SQL |
| CRM book | `crm_user_salesman` | **LIVE.** Roles `salesperson` / `manager` / `master`. Never CREATE. | BI only |

## Legend

| Status | Meaning |
|--------|---------|
| **Applied** | Hermes Lead GRANTed / created on steep-mode / ep-holy-recipe / neondb; authenticator checks true |
| **LIVE** | Skip-CREATE / probe path merged to `main` |
| **Schema lock** | App must not CREATE/ALTER; Hermes owns DDL |
| **CIM lockdown** | `nte_contacts.password_hash` is not SELECT-able by `authenticator` |

---

## Coder 2 BI core — Pack A2 APPLIED

| table | Was | product | Needed DML | Applied |
|-------|-----|---------|------------|---------|
| `morning_brief_settings` | permission denied CREATE/ALTER on **existing** table | Morning Brief | S/I/U | **DML OK** |
| `morning_brief_send_log` | CREATE denied + missing seq GRANT | Morning Brief | S/I + USAGE/SELECT on seq | **DML + seq OK** |
| `mom_snapshots` | TODO CREATE | MoM | S/I/U | **DML OK** |
| `gl_budget` | TODO CREATE | GL budget | S/I/U/D | **DML OK** — Phase 2 `version_kind` + `scope_*` via `app/lib/glBudget/owner-setup.sql` |
| `gl_budget_line` | TODO CREATE | GL budget | S/I/U/D | **DML OK** |
| `gl_budget_import_map` | TODO CREATE | GL budget Excel/CSV line→GL map | S/I/U/D | App-owned mapping |
| `gl_statement_layout` | TODO CREATE | GL statement layouts | S/I/U/D | App-owned mapping + `mapping.definition` jsonb; kind `pl`/`bs`/`cf` (Hermes: `owner-setup.sql`) |
| `audit_events` | TODO CREATE | audit | S/I | **DML OK** |
| `user_theme_preferences` | TODO CREATE | user_theme | S/I/U | **DML OK** |
| `membership_tab_permissions` | TODO CREATE | membership tabs | S/I/U/D | **DML OK** |
| schema `public` | CREATE denied | all BI | USAGE, CREATE | **CREATE OK** |

---

## Coder 4 Collections — Pack A3 APPLIED (`DATABASE_URL` / `authenticator`, NOT CRM)

| table | Needed DML | Applied |
|-------|------------|---------|
| `collection_promises` | S/I/U/D | **exact GRANT applied** |
| `collection_notes` | S/I/U/D | **applied** |
| `collection_task_follow_ups` | S/I/U/D | **applied** |
| `collection_letter_types` | S/I/U | **applied** |
| `collection_letter_assignments` | S/I | **applied** |
| `collection_chase_pauses` | S/I/U | **applied** |
| `collection_customer_logos` | S/I/U/D | **owner-setup.sql (post-pack)** |
| `collection_letterhead_settings` | S/I/U/D | **owner-setup.sql (post-pack)** |
| `collection_exceptions` | S/I/U/D | **APPLIED 2026-09-20** (CREATE + GRANT; tenants FK as owner) |
| `collection_assignments` | S/I/U/D | **owner-setup.sql (collector ownership)** |
| `collection_assignment_history` | S/I | **owner-setup.sql (collector ownership)** |
| schema `public` | USAGE | **applied** (Pack A1 also CREATE) |

Exact GRANT SQL (applied 2026-09-16):

```sql
GRANT USAGE ON SCHEMA public TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_promises TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_notes TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_task_follow_ups TO authenticator;
GRANT SELECT, INSERT, UPDATE ON public.collection_letter_types TO authenticator;
GRANT SELECT, INSERT ON public.collection_letter_assignments TO authenticator;
GRANT SELECT, INSERT, UPDATE ON public.collection_chase_pauses TO authenticator;
```

Post-pack logos / letterhead (owner SQL, not Hermes B2B):

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_customer_logos TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_letterhead_settings TO authenticator;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_exceptions TO authenticator;
```

Full CREATE+GRANT: `app/lib/collections/owner-setup.sql` (**#163 LIVE**). **RLS NOT enabled** on `collection_*`. Do **not** ENABLE RLS without policies.

---

## Coder 3 CRM — Pack B APPLIED (`CRM_DATABASE_URL` only)

Source: PR #164 — `app/lib/crm/schema.sql` + `docs/crm-hermes-sql.md`.  
App: never CREATE on request path; probe + 503 `TODO(backend)` (**#164 LIVE**).

**Ping Hermes if `CRM_DATABASE_URL` role ≠ `authenticator`.**

| Object | Action | Privileges | Applied |
|--------|--------|------------|---------|
| schema `public` | GRANT | USAGE | **OK** |
| `nte_customer` | **GRANT only — did not CREATE** | SELECT | **SELECT only** |
| `nte_contacts` | **GRANT only — did not CREATE** | INSERT, UPDATE; SELECT on all columns **except `password_hash`** | **CIM lockdown** |
| `nte_quotes_h` / `nte_quotes_d` / `nte_quotes_converted` | **GRANT only — did not CREATE / ALTER** | SELECT | **schema.sql (post-pack)** |
| `nte_so_h` / `nte_so_d` | **GRANT only — did not CREATE / ALTER** | SELECT | **schema.sql (post-pack)** |
| `crm_opportunities` | present | SELECT, INSERT, UPDATE | **full DML** |
| `crm_quotes` | present | SELECT, INSERT, UPDATE | **full DML** |
| `crm_activities` | present | SELECT, INSERT, UPDATE | **full DML** |
| `crm_audit_events` | present | SELECT, INSERT | **full DML** |
| `crm_prospects` | present | SELECT, INSERT, UPDATE | **full DML** |
| `crm_geo_cache` | present | SELECT, INSERT, UPDATE | **schema.sql (post-pack)** |

**No commissions** — do not add commission / GP% / pay-split columns or copy.

### CRM `password_hash` column exception (CIM lockdown)

`authenticator` must **not** `SELECT nte_contacts.password_hash`. Applied grant is table INSERT/UPDATE plus column SELECT with `password_hash` revoked. Re-running Pack B repeats `REVOKE SELECT (password_hash) ON public.nte_contacts FROM authenticator` so a table-level SELECT cannot reopen the column.

---

## Every `ensure*` that CREATEs (request path)

**Neon for every BI row = project `steep-mode-39006779` / endpoint `ep-holy-recipe-auab2r7a-pooler` / Vercel `DATABASE_URL`.**

| ensure* | Tables | Product | App CREATE now | Needed DML | Neon | Pack |
|---------|--------|---------|----------------|------------|------|------|
| `ensureReportsSchema` | `mike_reports`, `mike_report_schedules`, `mike_report_send_log` | Report Builder | Skip if catalog has them (#161 **LIVE**) | S/I/U/D + seq | **Applied** | A4 GRANT only |
| `ensureReportScheduleSchema` | same as reports | Report email | **No CREATE** (calls reports) | S/I/U/D | **Applied** | A4 |
| `ensureDashboardsSchema` | `mike_dashboards` | Dashboard Builder | Skip-CREATE (#161 **LIVE**) | S/I/U/D | **Applied** | A4 GRANT only |
| `probeHomeDashboardSchema` | `user_home_dashboards` | Dashboard home screen | Probe first / skip CREATE | S/I/U/D | **owner SQL** | — |
| `probeGroupDefaultReportSchema` | `user_group_default_report` | Nav group default report | Probe first / skip CREATE (no FKs) | S/I/U/D | **owner SQL** | — |
| `ensureAskSavedSchema` | `ask_mike_saved_prompts` | Ask Mike | Skip-CREATE (#160 **LIVE**) | S/I/U/D | **Applied** (CREATE skipped) | A5 GRANT only |
| `ensureAskScheduleSchema` | `ask_mike_schedules`, `ask_mike_schedule_send_log` | Ask Mike | Skip-CREATE (#160 **LIVE**) | S/I/U/D + seq | **Applied** | A5 GRANT only |
| `ensureThemeSchema` | `user_theme_preferences` | shell theme | Skip-CREATE (#162 **LIVE**) | S/I/U | **DML OK** | A2 |
| `ensureMomSchema` | `mom_snapshots` | AR/AP/Inventory MoM | Skip-CREATE (#162 **LIVE**) | S/I/U | **DML OK** | A2 |
| `ensureBriefingSchema` | `morning_brief_settings`, `morning_brief_send_log` | Morning Brief | Skip-CREATE (#162 **LIVE**) | settings S/I/U; log S/I + seq | **DML + seq OK** | A2 |
| `ensureGlBudgetSchema` | `gl_budget`, `gl_budget_line` | GL Budgets | Skip-CREATE (#162 **LIVE**) | S/I/U/D | **DML OK** | A2 |
| `ensureGlBudgetImportMapSchema` | `gl_budget_import_map` | GL budget import map | Probe + CREATE IF NOT EXISTS | S/I/U/D | **app SQL** | — |
| `ensureAuditSchema` | `audit_events` | master audit | Skip-CREATE (#162 **LIVE**) | S/I | **DML OK** | A2 |
| `ensureTabPermissionsSchema` | `membership_tab_permissions` | tab grants | Skip-CREATE (#162 **LIVE**, soft fail) | S/I/U/D | **DML OK** | A2 |
| `ensureProductAccessSchema` | `tenant_product_access` | tenant products | Skip-CREATE (#201 **LIVE**) | S/I/U/D | **App SQL** | — |
| `ensureCollectionsContextSchema` | `collection_promises`, `collection_notes` | Collections | Skip-CREATE when present (**#163 LIVE**) | S/I/U/D | **GRANTs applied** | A3 |
| `ensureLetterTypeSchema` | `collection_letter_types` | Collections | **#163 LIVE** | S/I/U | **GRANTs applied** | A3 |
| `ensureLetterAssignSchema` | `collection_letter_assignments` | Collections | **#163 LIVE** | S/I | **GRANTs applied** | A3 |
| `ensureChasePauseSchema` | `collection_chase_pauses` | Collections | **#163 LIVE** | S/I/U | **GRANTs applied** | A3 |
| `ensureFollowUpSchema` | `collection_task_follow_ups` | Collections | **#163 LIVE** | S/I/U/D | **GRANTs applied** | A3 |
| `ensureCustomerLogoSchema` | `collection_customer_logos` | Collections | Probe + skip-CREATE | S/I/U/D | **owner-setup.sql** | — |
| `ensureLetterheadSchema` | `collection_letterhead_settings` | Collections | Probe + skip-CREATE | S/I/U/D | **owner-setup.sql** | — |
| `ensureExceptionsSchema` | `collection_exceptions` | Collections | Probe + skip-CREATE (app CREATE omits tenants FK) | S/I/U/D | **APPLIED 2026-09-20** | — |
| `ensureImportHealthSchema` | `import_health_snapshots` | Workspace Import health | Probe + CREATE IF NOT EXISTS | S/I | **app SQL** | — |

No CRM `ensure*Schema`. Coder 3 walls were GRANT / missing-table on `CRM_DATABASE_URL`, not app DDL. `crm_user_salesman` is probe-only on BI (never CREATE).

---

## `app/lib/**/schema.sql` and owner SQL inventory

| File | Tables | Product | Neon | Notes |
|------|--------|---------|------|-------|
| `app/lib/reports/schema.sql` | `mike_reports*` | BI | BI | Owner GRANT; pack A4 GRANT only |
| `app/lib/dashboards/schema.sql` | `mike_dashboards` | BI | BI | Owner GRANT; pack A4 GRANT only |
| `app/lib/homeDashboard/schema.sql` | `user_home_dashboards` | BI | BI | Owner CREATE IF NOT EXISTS + GRANT `<DATABASE_URL_ROLE>`. App never CREATE. |
| `app/lib/groupDefaultReport/schema.sql` | `user_group_default_report` | BI | BI | Owner CREATE IF NOT EXISTS + GRANT `authenticator`. No FKs (authenticator lacks REFERENCES). App never CREATE. |
| `app/lib/askSaved/schema.sql` | `ask_mike_saved_prompts` | BI | BI | Pack SKIP CREATE |
| `app/lib/askSchedules/schema.sql` | `ask_mike_schedules*` | BI | BI | Pack SKIP CREATE |
| `app/lib/theme/schema.sql` | `user_theme_preferences` | BI | BI | Pack A2 from #162 — **applied** |
| `app/lib/mom/schema.sql` | `mom_snapshots` | BI | BI | Pack A2 — **applied** |
| `app/lib/briefing/schema.sql` | `morning_brief_*` | BI | BI | Pack A2; seq GRANT — **applied** |
| `app/lib/glBudget/schema.sql` | `gl_budget*`, `gl_budget_import_map` | BI | BI | Pack A2 CHECKs from #162 — **applied**. Import map is app SQL (probe + CREATE). |
| `app/lib/glBudget/owner-setup.sql` | `gl_budget` version/scope cols | BI | BI | Phase 2 Hermes ALTER on existing `gl_budget` — probe-only on the request path |
| `app/lib/audit/schema.sql` | `audit_events` | auth | BI | Pack A2 — **applied** |
| `app/lib/auth/tabPermissions.sql` | `membership_tab_permissions` | auth | BI | Pack A2 — **applied** |
| `app/lib/auth/productAccess.sql` | `tenant_product_access` | auth | BI | **#201 LIVE** — CREATE IF NOT EXISTS + GRANT; YB/MG BI-only seed |
| `app/lib/auth/crmRoles.sql` | `crm_user_salesman` (comment lock) | CRM book | BI | **LIVE table. GRANT only. Never CREATE. Never ALTER nte_*.** |
| `app/lib/collections/owner-setup.sql` | all `collection_*` | Collections | BI | **#163 canonical CREATE+GRANT — applied** + logos/letterhead + **2026-09-20 PTP columns + exceptions** |
| `app/lib/collections/promises.sql` | promises, notes | Collections | BI | |
| `app/lib/collections/letter-types.sql` | letter types | Collections | BI | |
| `app/lib/collections/letter-assignments.sql` | assignments | Collections | BI | |
| `app/lib/collections/chase-pauses.sql` | chase pauses | Collections | BI | |
| `app/lib/collections/task-follow-ups.sql` | follow-ups | Collections | BI | #163 |
| `app/lib/collections/customer-logos.sql` | customer logos | Collections | BI | post-pack |
| `app/lib/collections/letterhead.sql` | letterhead settings | Collections | BI | post-pack |
| `app/lib/collections/exceptions.sql` | disputes / exceptions | Collections | BI | post-pack |
| `app/lib/nteReadIndexes.sql` | indexes on NTE extracts | BI | BI | **owner only** — not GET path; **never ADD COLUMN** |
| `app/lib/crm/schema.sql` | crm_* + nte GRANT | CRM | CRM | **#164 canonical Pack B — applied** (pack adds `password_hash` REVOKE). Post-pack: quotes/SO SELECT, `crm_geo_cache`, crm_* follow-up columns. **No commission columns. No NTE_* ALTER.** |
| `app/lib/crm/contactOverrides.sql` | `crm_contact_overrides` | CRM contacts | BI | App-owned email / phone / job-title overrides. Probe then CREATE IF NOT EXISTS on **BI** `DATABASE_URL`. Never ALTER `NTE_*`. |
| `app/lib/crm/assignment.sql` | `crm_territories`, `crm_account_assignments`, `crm_account_assignment_history` | Ask Mike CRM book | BI | Territory + account assignment overlay. Probe then CREATE IF NOT EXISTS. Never ALTER `NTE_*`. Not Hermes. |
| `app/lib/importHealth/schema.sql` | `import_health_snapshots` | Workspace Import health | BI | App-owned row-count snapshots for extract deltas. Probe then CREATE IF NOT EXISTS. **No NTE_* ALTER.** |
| `app/lib/crm/activity.sql` | `crm_activities` | CRM | CRM | Schema lock |
| `app/lib/crm/audit.sql` | `crm_audit_events` | CRM | CRM | Schema lock |

---

## Auth + login (no ensure*; already on BI)

| Table / object | Product | Neon | Needed | Live | GRANT |
|----------------|---------|------|--------|------|-------|
| `users` | auth | BI | S/I/U | Expected (login works) | Pack A6 |
| `tenants` | auth | BI | S | Expected | Pack A6 |
| `memberships` | auth | BI | S/I/D | Expected | Pack A6 |
| `tenant_product_access` | auth | BI | S/I/U/D | **#201 LIVE** | `productAccess.sql` |
| `crm_user_salesman` | CRM book | BI | S/I/U/D | **LIVE** (never CREATE) | `crmRoles.sql` comment |
| `crm_territories` | CRM book | BI | S/I/U/D | App SQL | `assignment.sql` |
| `crm_account_assignments` | CRM book | BI | S/I/U/D | App SQL | `assignment.sql` |
| `crm_account_assignment_history` | CRM book | BI | S/I | App SQL (append-only) | `assignment.sql` |
| `crypt(text, text)` | auth | BI | EXECUTE | Login page already documents this wall | `GRANT EXECUTE … TO PUBLIC` |

---

## BI warehouse NTE (read-only, no app CREATE)

`authenticator` needs **SELECT**. Aging `nte_accounting_open_ar` is **already OK** (Coder 4). **Never ALTER `nte_*`.**

| Table | Product | Neon | Needed | Live |
|-------|---------|------|--------|------|
| `nte_invoice_h`, `nte_invoice_d` | BI sales / KPIs / 360 | BI | SELECT | Expected |
| `nte_accounting_open_ar` | BI AR + Collections aging | BI | SELECT | **OK — omit as a Collections hit** |
| `nte_accounting_open_ap` | BI AP | BI | SELECT | Expected |
| `nte_accounting_invoice_paid` | BI AR/AP paid | BI | SELECT | Expected |
| `nte_accounting_payments_ar`, `nte_accounting_payments_ap` | BI cash | BI | SELECT | Expected |
| `nte_inventory_value`, `nte_inventory_status` | BI inventory | BI | SELECT | Expected |
| `nte_so_h`, `nte_so_d` | BI open orders + CRM book | BI | SELECT | Expected |
| `nte_quotes_h`, `nte_quotes_d`, `nte_quotes_converted` | BI quotes | BI | SELECT | Expected |
| `nte_po_h`, `nte_po_d`, `nte_po_receipts` | BI purchasing | BI | SELECT | Expected / TODO(backend) if unload |
| `nte_glb` | BI GL actuals | BI | SELECT | Expected |

Purchasing `TODO(backend)` strings mean **missing extract columns**, not GRANTs. Do not ADD COLUMN to close them.

---

## What the applied pack closed

1. **Coder 2 hard hits** — CREATE/ALTER + DML + `morning_brief_send_log_id_seq` on steep-mode / ep-holy-recipe / neondb. **Done.**
2. **Coder 4 Collections** — exact authenticator GRANTs. RLS not enabled. **Done.** App skip-CREATE **#163 LIVE**.
3. **Coder 3 CRM** — crm_* DML; inform GRANT-only; **`password_hash` revoked**. **Done.** App probe + 503 **#164 LIVE**.
4. **Coder 1 / Ask Mike** — no CREATE in pack; GRANT only. **Done.**
5. **Schema privilege** — `USAGE, CREATE ON SCHEMA public` for `authenticator`. **Done.**

## Remaining (docs / owner GRANT only — not Hermes product work)

1. Confirm `tenant_product_access` GRANT if a new tenant cannot save product flags (`productAccess.sql`).
2. Confirm `crm_user_salesman` DML GRANT if Master Settings CRM salesman 503s (table already LIVE — do not CREATE).
3. Confirm Collections logos / letterhead GRANTs if those screens 503.
4. **Ping Hermes** if production `CRM_DATABASE_URL` user is not `authenticator`.
5. Do **not** ALTER `NTE_*`. Do **not** add commissions. Do **not** change Hermes B2B products.

## How to re-apply (idempotent)

1. Connect as **`neondb_owner`** to **`neondb`** on project **`steep-mode-39006779`** / endpoint **`ep-holy-recipe-auab2r7a-pooler`**.
2. Run [`scripts/hermes-lead-permissions.sql`](../scripts/hermes-lead-permissions.sql) Pack A then Pack B (Pack B on the `CRM_DATABASE_URL` session).
3. Confirm `REVOKE SELECT (password_hash)` still holds on `nte_contacts`.
4. For post-pack app tables, run the matching `app/lib/**/*.sql` (product access, Collections logos/letterhead, CRM schema GRANTs). **GRANT / CREATE IF NOT EXISTS only.**
5. Do **not** `ENABLE ROW LEVEL SECURITY` without policies.
6. Do **not** `ALTER` any `nte_*` warehouse table.
