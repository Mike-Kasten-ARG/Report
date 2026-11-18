# Morning Brief card drill (Ask why → Invoice / 360)

Chrome on `/executive-overview`. No extra first-paint fetches — links and Ask Mike questions are derived from the Brief payload plus sidebar filters.

Ask why uses the existing `openAskMike` event (same as Custom Brief, Dashboard cards, and 360 follow-ups). 360 URLs reuse the Collections/CRM deep-link contract (`/mikes-360/{kind}?{entity}=`) and also carry year / month / salesman / branch / product line when set.

Runtime source of truth: `app/lib/briefCardDrill.ts` (`BRIEF_CARD_DRILL_DOCS`, `briefCardDrill`).

| Card | Click-through dash | 360 when a matching filter is set | Ask why |
|---|---|---|---|
| Mike Says | Invoice Overview (drilldown if customer/SKU is set) | Customer, Product, Salesman, Product Line, or Vendor 360 | Why is the company {health} this morning? |
| Exception · YTD / sales mix | Invoice Overview | Same as sales cards | Why does the Brief flag this sales exception? |
| Exception · sales grade / MoM | Sales Scorecard | Salesman 360 | Why is the sales grade slipping? |
| Exception · overdue AR | AR Open (`overdue=1`) | Customer 360, else Salesman 360 | Why is overdue AR this high? |
| Exception · inventory shorts | Inventory Shorts | Product, Product Line, or Vendor 360 | Why are inventory shorts flashing? |
| Exception · fill rate | Operations Overview | Salesman or Product Line 360 | Why is fill rate off? |
| Exception · backorders | Operations Backorders | Salesman or Product Line 360 | Why are backorders elevated? |
| Exception · aged open orders | Open Orders | Customer or Salesman 360 | Why are open orders aging? |
| Exception · expiring quotes | Quotes (14 days) | Customer or Salesman 360 | Why are quotes expiring? |
| Exception · late inbound POs | Purchasing late inbound | Vendor 360 | Why are inbound POs late? |
| Forecasts | The prediction's existing dash href | Same family as the forecast | Ask why in Predict mode |
| Current AR / AR + Inv − AP | AR Open | Customer 360, else Salesman 360 | Why is AR / working capital this size? |
| Current AP | AP Open | Vendor 360 | Why is open AP this size? |
| Inventory value | Inventory Value | Product, Product Line, or Vendor 360 | Why is inventory valued here? |
| Yesterday / this week / last full week / MTD / LMTD / YTD / LYTD | Invoice Overview; Invoice drilldown when customer or product is set | Customer → Product → Salesman → Product Line 360 | Why are {window} invoice sales … versus the matching prior window? |

360 is omitted when no entity filter is set (the chooser page is not a useful Brief drill). Multi-select product lines do not open Product Line 360. UI copy is Y&B / Ask Mike BI only — never Hermes.
