import type { HelpArticle } from "../types";

export const OPEN_ORDER_DASH_ARTICLE: HelpArticle = {
  slug: "open-order-dash",
  title: "Open Order Dash",
  summary:
    "Live open sales orders, the Backorder Report, expiring quotes, and customer backlog. Sidebar filters apply. Morning Brief’s aged orders and Quotes expiring cards drill here.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Open Order Dash is",
      blocks: [
        {
          type: "p",
          text: "Open Order Dash is the live order-and-quote book. Open it from Open Order Dash. Landing page is Open Orders. Year, month, salesman, branch, product line, and price group apply.",
        },
        {
          type: "ul",
          items: [
            "Open Orders — Open Orders count, Open Merchandise $, Open Order $, Open Gross Profit $. Page filters: Age bucket (0-30 through 150+), Order status (Back Order, Shippable), Warehouse, Writer, Ship via, Customer. Click the US map to slice by state.",
            "Backorder Report — live open-order lines with QTY.BO > 0 (PROD is not SP). KPIs: BO lines, BO qty, BO $, orders with BO, avg age, Not On PO (lines whose PO# is blank), and a zero-price-lines chip. Bars and tables by Salesperson and by Order Writer. Filter by salesperson to see the writer breakdown; filter by writer to see the salesperson breakdown. Export CSV uses the same drilldown export as Open Orders.",
            "Quotes — Quoted $, Quoted GP $ / %, quote counts, % Quotes Fulfilled / Expired / Open. Days until expiration: 7, 14, 30, 60, or expired.",
            "Customer Breakdown — ranked open-order and quote metrics by customer.",
            "What If — sidebar splits Invoice, Open Orders, Returns, GL, AR, AP, Inventory, Operations, and Purchasing. Click Invoice for GP, price, sales, and cost prompts. Click Open Orders for its prompts: clear orders older than X days, cancel X% of backorders, increase costs by X%, ship all shippable, lose largest customer, prioritize highest-margin orders, increase warehouse capacity, and simulate supplier delays. Backorders, Quotes (convert X% of open quotes, raise prices), and Customer Breakdown sit on the Open Orders prompt page. Click Returns for return-rate prompts. Click GL for P&L profitability, working capital, debt/equipment, and next-quarter sales prompts. Click AR for collect outstanding / overdue, top overdue customers, on-time rate, and DSO prompts. Click AP for pay outstanding / overdue, discounts, and days-to-pay prompts. Click Inventory for shortage, value, GMROI, and demand prompts. Click Operations for fill rate, backorders, writers, invoice-to-ship, and warehouse prompts. Click Purchasing for open PO value, aged POs, commitments, top-vendor prices, largest-supplier delay, no-promise POs, partial receipts, and monthly purchasing activity.",
          ],
        },
      ],
    },
    {
      id: "backorder-report",
      heading: "Backorder Report (live SO lines)",
      blocks: [
        {
          type: "p",
          text: "Backorder Report reads live sales-order lines, matched to the same-tenant order header. A line counts when backorder quantity is greater than zero and the product is not the Seasonal No-Show SP exclusion. Not On PO is that same set with a blank PO# — ordered backorder lines that are not linked to a purchase order. Dollars are backorder quantity × net price only. The list price is not used: it is per price-per-UOM and differs from the order UOM on about 7% of lines (for example a case line with net 46.31 versus a each list price of 9.262). Net price is never missing, but it is 0 on some lines; those still count in line and qty totals at $0. The chip and BO $ subtitle show zero-price lines: N.",
        },
        {
          type: "p",
          text: "Salesperson is the order-header salesman code, labeled Code - Name (same format as Seasonal No-Show; names come from the invoice salesman catalog by tenant + code). Combined mode shows CPG 44 - Name. Order Writer is the header writer initials plus the operator name, labeled EM - Ellen Mayes. Writer keys are (tenant, writer): DG is Danny Gray in BF and Daniel Gray in CPG.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Not the same as Operations Backorders",
          text: "/api/ops/backorders on Operations Dash uses a different invoiced-rate grain (invoice lines and fill/backorder rates over the invoice window, plus a separate open-SO list). Those numbers will not match this live open-order line $ report. The Operations Backorders view stays as it is — do not reconcile the two pages to each other.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use it",
      blocks: [
        {
          type: "ul",
          items: [
            "You need backlog dollars, aged open orders, or quotes about to expire.",
            "You need live backorder lines, qty, and $ by salesperson or order writer — not invoiced backorder rate.",
            "Morning Brief Needs attention pointed at Aged open orders or Quotes expiring (14-day window).",
            "Ask Mike for a summary; open the dash to filter by writer, warehouse, or age bucket.",
          ],
        },
      ],
    },
    {
      id: "how-to-use",
      heading: "How to use it",
      blocks: [
        {
          type: "ol",
          items: [
            "Set Filters, then pick an Age bucket or Order status on Open Orders.",
            "Use Order Status Breakdown, Open Orders by Branch, Aging Breakdown, and Open Orders Mapped.",
            "Open Backorder Report for live BO lines. Filter Salesperson to see who wrote those orders; filter Writer to see which salespeople still have BO. Click a bar, KPI, or table row for order lines (tenant is carried). Export CSV from the page or a table.",
            "On Quotes, set Days until expiration to match the Brief (14) or your own window.",
            "Customer Breakdown bars drill toward quote or order detail for that account.",
          ],
        },
      ],
    },
    {
      id: "what-you-cannot",
      heading: "What you cannot do here",
      blocks: [
        {
          type: "ul",
          items: [
            "Enter or ship an order, or convert a quote in the ERP from this dash.",
            "Treat open-order $ as invoiced merchandise. Invoice Dash is billed; this is still open.",
            "Match Backorder Report totals to Operations Dash /api/ops/backorders. That API is invoiced-rate grain; this page is live SO lines. Operations stays as is.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Questions that work",
      blocks: [
        {
          type: "examples",
          items: [
            {
              title: "Open book",
              prompt: "How much open order merchandise do we have, and how much is aged?",
              why: "Open Orders KPIs and aging.",
            },
            {
              title: "Live backorders",
              prompt: "Which salespeople and order writers have the most live backorder dollars?",
              why: "Backorder Report — BO $ by salesperson and by writer.",
            },
            {
              title: "Expiring quotes",
              prompt: "Which quotes expire in the next 14 days, and what is quote conversion?",
              why: "Quotes — same window Morning Brief uses for Quotes expiring.",
            },
          ],
        },
      ],
    },
    {
      id: "troubleshooting",
      heading: "Troubleshooting",
      blocks: [
        {
          type: "ul",
          items: [
            "Empty aging or map. — Clear Warehouse / Writer or widen Age bucket.",
            "Backorder $ looks low versus Operations. — Different grain. This page is live SO lines × NET.PRICE. /api/ops/backorders is invoiced-rate. Operations stays as is.",
            "Zero-price lines: N is not zero. — NET.PRICE is 0 on those lines; they still count in lines and qty at $0.",
            "Quote % looks impossible. — Check Days until expiration; Expired versus Open are different slices.",
            "Tab missing. — Open Order Dash is a User Master grant.",
          ],
        },
      ],
    },
  ],
};
