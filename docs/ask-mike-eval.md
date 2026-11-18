# Ask Mike eval pack

Grounded questions across the dashes Ask Mike can read. Every numeric claim must come from a tenant-scoped dashboard API. If the number is unknown, Mike should say so and point at the matching dash.

| # | Domain | Question | Expected tools |
|---|--------|----------|----------------|
| 1 | Morning Brief | How healthy is the company this morning? | `get_executive_overview` |
| 2 | Invoice | What is YTD GP% on invoices? | `get_invoice_kpis` |
| 2b | Invoice | Where is freight eating GP this month? | `get_invoice_freight` |
| 2c | Invoice | Where is margin leaking this month? | `get_invoice_margin_leak` |
| 2d | Invoice | Why is this down? | `get_kpi_why_down` |
| 3 | Returns | Which customers have the most return dollars? | `get_returns_overview` |
| 4 | Purchasing | How much is open on POs and which inbound is late? | `get_purchasing_overview`, `get_purchasing_late_inbound` |
| 5 | Inventory | What is inventory value and which SKUs are short? | `get_inventory_overview`, `get_inventory_shorts` |
| 5b | Inventory | What is inventory GMROI and how fast is stock turning? | `get_inventory_gmroi` |
| 6 | Operations | What is fill rate and the backorder picture? | `get_operations_overview`, `get_ops_backorders` |
| 7 | AR/AP | How much AR is overdue versus AP overdue? | `get_ar_ap_summary` |
| 7b | Invoice / AR | What is YTD merchandise sales, and what percent of open AR is overdue? | `get_sales`, `get_ar_ap_summary` |
| 7c | Invoice / Inventory | What is YTD sales and inventory value? | `get_sales`, `get_inventory_overview` |
| 8 | GL | What is GL product sales YTD and the quick ratio? | `get_gl_overview`, `get_gl_ratios` |
| 9 | Open Orders | How much is in open orders and expiring quotes? | `get_open_orders_summary` |
| 10 | Scorecards | What is the sales scorecard grade? | `get_sales_scorecard` |
| 10b | Scorecards | What is the salesperson scorecard rank vs other reps? | `get_salesperson_scorecard` |
| 11 | Customer 360 | How healthy is this customer and what should I do next? | `get_customer_360` |
| 12 | Vendor 360 | How healthy is this vendor and what should I do next? | `get_vendor_360` |
| 13 | Salesman 360 | How healthy is this salesman and what should I do next? | `get_salesman_360` |
| 14 | Product Line 360 | How healthy is this product line and what should I do next? | `get_product_line_360` |
| 15 | Product 360 | How healthy is this product and what should I do next? | `get_product_360` |

Cases live in `app/lib/askEval.ts` (`ASK_EVAL_CASES`). The same chips appear as starters in the Ask Mike panel.

## Run

```bash
# Router + tool-registry check (no tenant DB required)
npm run ask-eval

# Live answers against a signed-in tenant session
ASK_EVAL_URL=https://web-app-data.vercel.app ASK_EVAL_COOKIE='...' npm run ask-eval -- --live
```

A live pass means: the expected tool ran, source chips came back, and the answer does not look estimated. Failures should be fixed in the tool registry or prompt, not by inventing numbers.
