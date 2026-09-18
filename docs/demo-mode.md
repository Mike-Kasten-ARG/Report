# Master-only Demo Mode

Demo Mode exists only for Master login. It never copies warehouse tables and never `ALTER`s `NTE_*`. Ask Mike BI / CRM / Collections keep reading live Y&B tenant data from Neon; only **identity and branding** are rewritten for the session.

## Company

User-facing demo company is **Mike's Supply House** (not Northline / Northline Supply). Real dollars, dates, invoice numbers, and account numbers stay real.

## Mapping

`app/lib/demo/overlay.ts` is the single mapper.

- Stable key (real customer id / contact id / salesman code or name) → FNV-1a → word banks.
- Same real id always yields the same fictional name (no demo jitter).
- Applied at API JSON boundaries (`demoJson` / `applyDemoOverlay`) and UI formatters (tenant chrome, salesman filter **labels**, choosers, 360 filter lines).
- Filter **values** stay real (`salesmen` option values, `selectedSalesman`, scorecard `salesman` keys, book-scope `cust_num` / `slsman`) so CRM book roles and sidebar SQL filters keep working.
- Display fields (`name`, `customerName`, `customer`, contact names, tenant labels) are rewritten. Account numbers, invoice numbers, and dollars stay real.
- Letterhead GET/PDF sender shows Mike's Supply House while Demo is on; the real `collection_letterhead_settings` row is not overwritten.

## Session

Master JWT flag `demoMode` plus cookie `mcubed-demo-mode` (`1` / `0`). Turning Demo **off** writes `0` — the cookie is never deleted, because a missing cookie lets a stale JWT snap back on.

On every JWT access, Master `demoMode` is resolved in this order: explicit `update()` payload, then the cookie, then the JWT. That way `POST /api/auth/session` `{ demoMode: false }` stays off on the next `GET`. Non-master sessions always get `demoMode: false` and never see the toggle or DEMO badge.

## Chrome

Master chrome (`DemoChromeCluster`) stays out of the BI / Collections wordmark row. The rail layout is a full-width row under the product switcher so the logo cannot cover the switch or steal the center click. CRM keeps the inline cluster beside the switcher, isolated so it stays clickable if the header wraps.
