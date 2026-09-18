# Master-only Demo Mode

Demo Mode exists only for Master login. It never copies warehouse tables and never `ALTER`s `NTE_*`. Ask Mike BI / CRM / Collections keep reading live Y&B tenant data from Neon; only **identity and branding** are rewritten for the session.

## Company

User-facing demo company is **Mike's Supply House** (not Northline / Northline Supply). Real dollars, dates, invoice numbers, and account numbers stay real.

## Mapping

`app/lib/demo/overlay.ts` is the single mapper.

- Stable key (real customer id / contact id / salesman code or name) → FNV-1a → word banks.
- Same real id always yields the same fictional name (no demo jitter).
- Applied at API JSON boundaries (`demoJson` / `demoPayload` / `applyDemoOverlay`), CRM server actions, table exports, SSR account/opportunity/quote/order pages, and UI formatters (tenant chrome, salesman filter **labels**, choosers).
- Ask Mike / Why answers overlay salesman **query params and link labels** (`salesman=Avery+Walsh`, not Inform `NATHAN+WEISS`). The Ask Mike subtitle uses Mike's Supply House and skips empty/`all` filters instead of “salesman all”. Invoice Variance Demo name rows overlay the same salesman query on display links; Salesman 360 SQL maps the Demo name back to the real Inform value.
- Ask Mike header Demo Mode follows the cookie (`mcubed-demo-mode`) then the session flag, same order as the JWT callback, so a stale `session.user.demoMode` cannot keep the subtitle on “Tenant data”.
- Filter **values** stay real (`salesmen` option values, string `customers` chooser lists, `selectedSalesman`, book-scope `cust_num` / `slsman`) so CRM book roles and sidebar SQL filters keep working.
- Opportunity / quote **titles** are rewritten to a stable fictional deal name (so ANY BREAKERS / NET POWER / EATON do not leak). Account, contact, salesman, vendor, product-line, email, phone, and company display fields are rewritten. CRM contact **edits** (email / phone / job title) write to `crm_contact_overrides` using the **real** contact id. After an override is saved, Demo still overlays display names but keeps the saved email / phone / job title so the change is visible.
- Vendor / product-line / SKU-prefix **filter values** stay real; dropdown **labels** are overlaid (`overlayFilterOption` and, for product-line / price-group lists, `{ value, label }` from `applyDemoOverlay`).
- Purchasing **Top vendors by open $** chart labels go through `overlayVendorName` (dollars stay real). Catalog vendor option values stay real so SQL / URL filters still match.
- First paint: root layout reads `mcubed-demo-mode` and `useDemoMode` trusts that hint while the session is loading so chrome does not flash Y&B. After hydrate, a present cookie still wins over a stale JWT. BI home / workspace-chooser welcome copy uses the same cookie + session overlay (Mike's Supply House, not Y&B).
- Letterhead GET/PDF sender shows Mike's Supply House while Demo is on; the real `collection_letterhead_settings` row is not overwritten.
- The Demo toggle lives on its own sidebar rail under the product mark so the BI wordmark cannot cover it.

## Session

Master JWT flag `demoMode` plus cookie `mcubed-demo-mode` (`1` / `0`). Turning Demo **off** writes `0` — the cookie is never deleted, because a missing cookie lets a stale JWT snap back on.

On every JWT access, Master `demoMode` is resolved in this order: explicit `update()` payload, then the cookie, then the JWT. That way `POST /api/auth/session` `{ demoMode: false }` stays off on the next `GET`. Non-master sessions always get `demoMode: false` and never see the toggle or DEMO badge.
