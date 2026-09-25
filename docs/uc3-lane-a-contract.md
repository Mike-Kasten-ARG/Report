# UC3 Lane A — stacking contract

Teammates can stack UI polish / extra tests on this. Do not rename these fields or the filter param without coordinating.

## Salesman code column (NTE)

**Canonical code:** `public.nte_invoice_h.slsman` (`text`)

**Why (inspected, not guessed):**

- Live Neon schema (`steep-mode-39006779` / `neondb`): `nte_invoice_h` has `slsman` (code) and `slmn_name_full` (display name only).
- `nte_customer` has **no** salesman column.
- Same Inform codes also live on `nte_so_h.slsman` and `nte_quotes_h.slsman`.
- AR open uses `nte_accounting_open_ar.slsmn` (different spelling) — enforcement maps the same codes onto that column.
- Invoice header is the primary BI sales grain (~242k rows / 87 distinct codes). Validation of assigned codes unions distinct `TRIM(slsman)` from `nte_invoice_h` + `nte_so_h` for the tenant (same sources CRM admin already reads). Never invent codes. **No ALTER on NTE_*.**

Filter **values** are Inform codes (`H`, `CT`, `76`). Labels may show `slmn_name_full`. Legacy display-name URL values are mapped back to codes server-side.

## User-table fields (app-owned)

New table `public.user_salesman_scope` (probe + `CREATE TABLE IF NOT EXISTS`, same pattern as `tenant_product_access`). **Not** on `users` / `memberships` / `crm_user_salesman` (Lane B owns CRM user-master fields).

| Column | Type | Values |
| --- | --- | --- |
| `user_id` | uuid | FK `users.id` |
| `tenant_id` | uuid | FK `tenants.id` |
| `user_type` | text | `tenant_admin` \| `salesman` |
| `slsman_codes` | text[] | Inform codes from `nte_invoice_h.slsman` (empty for Tenant Admin) |
| PK | | `(user_id, tenant_id)` |

Page-level `membership_tab_permissions.allowed_tabs` is unchanged. Platform `users.is_master` is unchanged.

## Filter param shape

| | |
| --- | --- |
| **Name** | `salesman` (query string + Ask Mike / report body field — same name) |
| **Format** | CSV multi-select of Inform codes: `salesman=CT,H` |
| **Also accepted** | repeated params `salesman=CT&salesman=H` (same as `productLine`) |
| **All / All mine** | omit, empty, or `salesman=all` |
| **Admin / Master / Demo** | omitted/`all` = every tenant rep |
| **Salesman** | omitted/`all` = all **assigned** codes (“All mine”); any requested list is **intersected** with assigned codes. Foreign-only request → empty result (no other-rep data). |

Session JWT also carries `userType` + `slsmanCodes` for the active tenant so every server path can enforce without a second lookup.

## Screens that show a salesman filter

**Global BI sidebar** (`Sidebar` / `SidebarFilters` on `AppShell`): Invoice Dash, Morning Brief, scorecards, 360s, Ask Mike drawer, Returns, Ops, AR, Report Studio, Dashboard Studio.

**Extra choosers:** `/mikes-360/salesman`, `/executive-scorecards/salesperson`.

**No salesman filter (do not force-scope):** Import health / freshness (admin/settings, unfiltered), Collections shell, CRM owner chips (Lane B / existing CRM book), GL / Purchasing / Inventory (no salesman dimension).
