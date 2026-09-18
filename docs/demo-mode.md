# Master-only Demo Mode

Demo Mode exists only for Master login. It never copies warehouse tables and never `ALTER`s `NTE_*`. Ask Mike BI / CRM / Collections keep reading live Y&B tenant data from Neon; only **identity and branding** are rewritten for the session.

## Company

User-facing demo company is **Mike's Supply House** (not Northline / Northline Supply). Real dollars, dates, invoice numbers, and account numbers stay real.

## Mapping

`app/lib/demo/overlay.ts` is the single mapper.

- Stable key (real customer id / contact id / salesman code or name) → FNV-1a → word banks.
- Same real id always yields the same fictional name (no demo jitter).
- Applied at API JSON boundaries (`demoJson` / `applyDemoOverlay`) and UI formatters (tenant chrome, salesman filter **labels**, choosers).
- Filter **values** stay real (`salesmen` option values, `selectedSalesman`, book-scope `cust_num` / `slsman`) so CRM book roles and sidebar SQL filters keep working.
- Letterhead GET/PDF sender shows Mike's Supply House while Demo is on; the real `collection_letterhead_settings` row is not overwritten.

## Session

Master JWT flag `demoMode` plus cookie `mcubed-demo-mode`. Non-master sessions always get `demoMode: false` and never see the toggle or DEMO badge.
