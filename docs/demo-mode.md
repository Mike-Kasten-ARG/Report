# Master-only Demo Mode

Demo Mode exists only for Master login. It never copies warehouse tables and never `ALTER`s `NTE_*`. Ask Mike BI / CRM / Collections keep reading live Y&B tenant data from Neon; only **identity and branding** are rewritten for the session.

## Company

User-facing demo company is **Mike's Supply House** (not Northline / Northline Supply). Real dollars, dates, invoice numbers, and account numbers stay real.

## Mapping

`app/lib/demo/overlay.ts` is the single mapper.

- Stable key (real customer id / contact id / salesman code or name) → FNV-1a → word banks.
- Same real id always yields the same fictional name (no demo jitter).
- Applied at API JSON boundaries (`demoJson` / `demoPayload` / `applyDemoOverlay`), CRM server actions, table exports, SSR account/opportunity/quote/order pages, and UI formatters (tenant chrome, salesman filter **labels**, choosers).
- Filter **values** stay real (`salesmen` option values, string `customers` chooser lists, `selectedSalesman`, book-scope `cust_num` / `slsman`) so CRM book roles and sidebar SQL filters keep working.
- Opportunity / quote **titles** stay except real account-name substrings, Y&B tokens, and product-brand tokens (EATON, NET POWER, SKU prefixes, and the same list used for softness chips).
- Emails and phones are rewritten (no `@yblighting.com`). Vendor **display** names and product-line / SKU-prefix labels are rewritten. Filter **values** stay real (`vendors`, `productLines`, `selectedVendor`) so SQL and URL params still match.
- Letterhead GET/PDF sender shows Mike's Supply House while Demo is on; the real `collection_letterhead_settings` row is not overwritten.
- The Demo toggle lives on its own sidebar rail under the product mark so the BI wordmark cannot cover it.
- Home welcome subtitles overlay on the client so Demo OFF does not leave Mike's Supply House until reload. `SessionProvider` is seeded from the server session to avoid a first-paint Y&B flash.

## Session

Master JWT flag `demoMode` plus cookie `mcubed-demo-mode` (`1` / `0`). Turning Demo **off** writes `0` — the cookie is never deleted, because a missing cookie lets a stale JWT snap back on.

On every JWT access, Master `demoMode` is resolved in this order: explicit `update()` payload, then the cookie, then the JWT. That way `POST /api/auth/session` `{ demoMode: false }` stays off on the next `GET`. Non-master sessions always get `demoMode: false` and never see the toggle or DEMO badge.
