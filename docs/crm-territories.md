# CRM territories + account assignment

Ask Mike CRM overlay on **BI `DATABASE_URL`**. Extends the existing book (`crm_user_salesman` + `nte_so_h.cust_num`) — it does not replace it. **Never ALTER `NTE_*`.** Not Hermes.

Coder 5 roles UI (`/master-settings/crm-salesman`, book-mode badge) is unchanged. Import helpers from `app/lib/auth/crmAcl.ts`.

## Who sees what

Same `CrmBookScope` as live lists:

| Role | Book |
| --- | --- |
| Salesperson | Assigned accounts (SO book **plus** `crm_account_assignments` for their Inform codes) |
| Manager | Team codes (or full tenant when `slsman='*'` / no codes) |
| Admin / Master | All |

Managers and admins write territories / reassignments. Salespeople read their assigned book.

## Tables (probe + CREATE IF NOT EXISTS)

Owner SQL: [`app/lib/crm/assignment.sql`](../app/lib/crm/assignment.sql). App probes `SELECT 1 … LIMIT 0` first.

| Table | Purpose |
| --- | --- |
| `crm_territories` | Coverage rule: salesperson + optional geo / branch / customer type |
| `crm_account_assignments` | Current account owner (`customer_num` → `slsman`) |
| `crm_account_assignment_history` | Append-only who / when / from → to |

Territory match is **AND** across set dimensions. Empty geo / branch / customer type are wildcards.

Applying a territory writes assignment rows (and history when the owner changes). Book visibility unions those customer numbers with `nte_so_h`.

## APIs (Coder 5 can consume later)

| Method | Path | Who |
| --- | --- | --- |
| GET / POST | `/api/crm/territories` | Read: book. Write: manager / admin |
| GET / PATCH | `/api/crm/territories/[id]` | Same |
| POST | `/api/crm/territories/[id]/apply` | Manager / admin. Body: `accounts[]` and/or `customerNums[]` |
| GET / POST | `/api/crm/assignments` | Read: book. POST reassigns (`customerNum`, `slsman`, optional `territoryId`, `reason`) |
| GET | `/api/crm/assignments/history?customer=` | Book-scoped from → to |

Ask Mike CRM tools (read-only): `get_crm_territories`, `get_crm_account_assignment`, `get_crm_assignment_history`.

## Helpers (`crmAcl`)

```ts
import {
  canManageCrmAssignments,
  canAssignToSlsman,
  assignmentVisibleToScope,
  matchTerritoryRule,
  mergeBookCustomerNums,
  parseTerritoryWrite,
  parseAssignmentWrite,
} from "../../lib/auth/crmAcl";
```
