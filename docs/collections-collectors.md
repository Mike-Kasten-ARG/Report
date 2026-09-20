# Collections · Collector ownership

Assign customers to collectors and work each person’s queue. No payment posting. No Hermes changes. No `NTE_*` ALTER. Promise-to-pay writes stay on the existing promise desk.

## Routes

| Surface | Path |
|---|---|
| Page (nav: **Collectors**) | `/collections/collectors` |
| Individual queue (same desk) | `/collections/collectors?owner=pat` |
| Task List queue | `/collections/task-list?owner=pat` |
| Desk API | `GET /api/collections/collectors` |
| Assign | `GET` / `POST /api/collections/assignments` |
| History | `GET /api/collections/assignments/history` |

Human-facing identity is the collector **name**. Query strings and JSON use `owner`, never an internal user id.

## What it covers

- Assign / unassign a customer or task to a collector
- Individual collector queues (Collectors desk + Task List filter)
- Balance by collector
- Overdue follow-ups
- Broken promises (read-only from promise history)
- Activity (assignments, notes, letters, kept / broken / cancelled)
- Recovery = kept $ ÷ (kept $ + broken $)

## PTP coordination (Coder 3 / #326)

This desk **reads** published PTP (#326) and disputes (#329) contracts. It does not write `collection_promises` or `collection_exceptions`.

| Read | Source |
|---|---|
| Broken / open counts, pause chase, remaining $ | `GET /api/collections/promises/summary` |
| `brokenPromises[]` | `GET /api/collections/promises?broken=true` |
| Promise history | `GET /api/collections/promises?customerId=` (`history[]`) |
| Open exceptions / counts | `GET /api/collections/exceptions/summary` (`customers`, `byCustomerId`, `openExceptions[]`, `counts`) |
| Types | `ptpContract.ts`, `exceptionContract.ts` |

Recovery = kept $ ÷ (kept $ + **broken remaining $**). Exception counts come from the #329 summary.

## Owner SQL

[`app/lib/collections/assignment.sql`](../app/lib/collections/assignment.sql) and the Collectors section of [`owner-setup.sql`](../app/lib/collections/owner-setup.sql). Probe first, then `CREATE IF NOT EXISTS`. Grant `collection_assignments` S/I/U/D and history INSERT to the app role.
