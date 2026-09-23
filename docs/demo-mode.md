# Demo Mode (Master toggle + shareable customer demo)

Demo Mode never copies warehouse tables and never `ALTER`s `NTE_*`. Ask Mike BI / CRM / Collections keep reading live Y&B tenant data from Neon; only **identity and branding** are rewritten for the session.

There are two ways to turn the overlay on:

1. **Master toggle** — Master login only. Same cookie / JWT switch as before. Masters can turn it off.
2. **Forced customer-demo login** — a dedicated user (`forceDemo` / username `Demo`) gets the **same** Mike's Supply House overlay on every session. The toggle is hidden. They cannot see real Y&B branding.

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
- First paint: root layout ORs a forced-demo session (`forceDemo` / username `Demo`) with `mcubed-demo-mode`. `useDemoMode` trusts that hint while the session is loading so chrome does not flash Y&B. After hydrate, a present cookie still wins over a stale JWT **for Masters**. Forced demo users stay on even if a leftover cookie is `0`. BI home / workspace-chooser welcome copy uses the same cookie + session overlay (Mike's Supply House, not Y&B).
- Letterhead GET/PDF sender shows Mike's Supply House while Demo is on; the real `collection_letterhead_settings` row is not overwritten.
- The Demo toggle lives on its own sidebar rail under the product mark so the BI wordmark cannot cover it.

## Session

Master JWT flag `demoMode` plus cookie `mcubed-demo-mode` (`1` / `0`). Turning Demo **off** writes `0` — the cookie is never deleted, because a missing cookie lets a stale JWT snap back on.

On every JWT access, Master `demoMode` is resolved in this order: explicit `update()` payload, then the cookie, then the JWT. That way `POST /api/auth/session` `{ demoMode: false }` stays off on the next `GET`.

Non-master, non-demo sessions always get `demoMode: false` and never see the toggle or DEMO badge.

## Shareable customer demo login

Forced demo reuses `app/lib/demo/overlay.ts` — no second mapper. Detection lives in `app/lib/demo/forceFlag.ts`:

1. Session / JWT `forceDemo` (optional DB column `users.force_demo` maps to it)
2. Username `Demo` (always, case-insensitive), plus extras from env `DEMO_USERNAMES`

That user is **not** Master. They do not get Ask Mike Admin / Master Settings. They do get:

- Overlay always on (Mike's Supply House)
- Demo badge + company mark; **toggle hidden** (`data-demo-forced="true"`)
- BI + CRM + Collections product access (even when YB `tenant_product_access` is BI-only)
- CRM **manager · full book** (not Master admin)
- Explore membership on the Y&B tenant (`readonly`; all grantable tabs when `allowedTabs` is null)

Masters keep the existing toggle. A leftover Master “off” cookie is overwritten to `1` for the demo login so first paint does not flash Y&B.

### Credentials (do not put on public legal pages)

Shareable default after owner seed:

| Field | Value |
|-------|--------|
| URL | https://askmike.tools |
| Username | `Demo` |
| Password | `AskMike123` |

Optional: set `DEMO_USERNAMES=demo,partner` to treat extra usernames as forced-demo without a column.

### How to create / login

**Preferred — owner SQL (Neon `neondb_owner` on BI `DATABASE_URL`):**

1. Run [`scripts/seed-demo-user.sql`](../scripts/seed-demo-user.sql) once as owner.
2. Sign in at https://askmike.tools as `Demo` / `AskMike123`.
3. Confirm BI / CRM / Collections switcher, Mike's Supply House chrome, **no** Demo toggle, and no Y&B wordmark.

**Also works without the column:** Ask Mike Admin → Users → create username `Demo`, password `AskMike123`, **not** Master, membership on the **yb** tenant, role `readonly`, leave tab grants at the default (all). The username alone forces overlay + products.

Internal rotate notes: [`scripts/README-demo-login.md`](../scripts/README-demo-login.md).

### Smoke notes (force-on + toggle hidden)

1. Master: Demo toggle still appears; off writes cookie `0` and shows real Y&B chrome.
2. Sign out, sign in as `Demo` / `AskMike123`.
3. Overlay is on immediately (no Y&B flash). Sidebar rail shows the DEMO badge + Mike's Supply House. There is **no** `demo-mode-toggle` button. Chrome has `data-demo-forced="true"`.
4. Open `/`, `/crm`, `/collections`. Names/brands are fictional; dollars and invoice numbers stay real.
5. `POST /api/auth/session` `{ demoMode: false }` does not turn overlay off for `Demo`.
6. Master can still toggle off after signing back in.
7. Confirm `content/legal/*` does not contain the demo password.
