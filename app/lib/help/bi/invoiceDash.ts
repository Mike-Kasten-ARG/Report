import type { HelpArticle } from "../types";

export const INVOICE_DASH_ARTICLE: HelpArticle = {
  slug: "invoice-dash",
  title: "Invoice Dash",
  summary:
    "Merchandise dollars, invoice count, GP%, mix, trends, and variance for the sidebar window. Drill any KPI or chart to Raw Data. Mike quotes the same booked numbers.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Invoice Dash is",
      blocks: [
        {
          type: "p",
          text: "Invoice Dash is the shipped-invoice book in Ask Mike BI. Open it from Home or Invoice Dash in the sidebar. Landing page is Invoice Overview. You can scan, sort, drill, and export. You cannot edit an invoice.",
        },
        {
          type: "ul",
          items: [
            "Overview — Total Revenue, Invoice Count, Avg Invoice Value, Active Customers, Gross Profit %, plus salesman and monthly charts. Money KPIs show compact values (for example $97.27M); hover or drill for the exact signed amount. Revenue and Invoice Count compare the displayed sidebar range to the immediately preceding span of equal length (same inclusive day count, ending the day before the range starts) and say vs prior period; hover the change for the compared dates. If that prior window starts before the tenant’s first invoice, the tiles say No prior-period data instead of a percent.",
            "Detail — Revenue, Invoices, Avg Value, GP %, monthly “Invoice Forecast” (actual monthly merchandise, not Predict), and month-to-month by year.",
            "Margin Report — Sales $ YTD, Margin $ / % YTD and MTD, monthly margin, top and bottom customers and products, Biggest GP$ drops.",
            "Trends — On Fire, Soft Spot, 3-Month Pace, Ticket Size, this year vs last year, Heating Up / Cooling Off salesmen, Customer Whales, invoice-size mix.",
            "Variance — merchandise $ by Salesman or Customer, MoM or YoY. Downs sort first and expand into product and product-line mix.",
            "Top / Bottom Products/Customers — rank SKUs or accounts by Sales, Units, Hits, GP$, GP%, or YoY.",
            "State Breakdown — ship-to heat map and Sales by State.",
            "Ship Via — Ship Via Distribution and Ship Via Summary.",
            "Freight — Freight eater invoices and ship via, customer freight eaters, and house GP changes from freight (billed, cost, under-recovery, freight GP$ / pts).",
            "Margin Leak — ranked invoices and customers by total $ damage from freight, discount / misc, and cost shortfall vs house GP%. House rollup is MoM / YoY.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Raw Data is a drill, not a tab",
          text: "Click a KPI, bar, state, or table row for Raw Data. Right-click opens it in a new tab. Export CSV and Excel live there (capped). The subtab bar does not list Drilldown.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use Invoice Dash",
      blocks: [
        {
          type: "ul",
          items: [
            "You need merchandise $, invoice count, or GP% for the sidebar window — or the table behind a Mike number.",
            "You want salesman or customer variance, margin drops, freight eating GP, margin leak by freight / discount / cost, or who is heating up versus last year.",
            "You need to export invoice headers or lines.",
            "Ask Mike first when you only need one KPI. Open the dash when you need to scan, sort, or export.",
          ],
        },
      ],
    },
    {
      id: "the-numbers",
      heading: "How the numbers work",
      blocks: [
        {
          type: "ul",
          items: [
            "Total Revenue / Sales / Merchandise Amount — merchandise dollars on the invoice header for the filtered window.",
            "Invoice Count — invoice headers, not lines.",
            "Avg Invoice Value — merchandise $ ÷ invoice count.",
            "Active Customers — distinct customers with at least one invoice.",
            "Gross Profit % — GP dollars ÷ merchandise dollars.",
            "Freight billed / freight cost — freight charged to the customer and freight cost on the invoice header. Damage / under-recovery is cost minus billed, never below zero.",
            "Freight GP$ / pts — billed minus cost, and that dollars ÷ merchandise $.",
            "Margin leak freight — same formula as Freight: GREATEST(0, freight_cost − frt). Blank freight cost is $0.",
            "Margin leak discount / misc — GREATEST(0, −misc_chg). Header misc credit only. There is no invoice disc$ column. UNIT.PR is Inform C-price (~100× net), not a discount.",
            "Margin leak cost — GREATEST(0, mdse_amt × house GP% − gp_dollar). House GP% is this window’s SUM(gp_dollar) ÷ SUM(mdse_amt). gp_dollar is merchandise GP (mdse − inv_net_cost).",
            "Margin leak total — freight + discount / misc + cost, ranked worst first.",
            "Hits on product ranks — unique invoices that contain the SKU.",
            "GP% ranks require at least $1,000 in sales so tiny tickets do not win the list.",
          ],
        },
        {
          type: "p",
          text: "Overview KPI tiles compare the displayed sidebar range to the prior period of equal length that ends the day before the range starts (exact inclusive day-count — not the same calendar dates one year earlier, which overlaps multi-year ranges, and not a calendar-aligned shift by range length, which can differ by a leap day). Label is vs prior period. Hover the change for the compared dates. When the prior window starts before the tenant’s first invoice date (MIN invoice date for the same tenant / branch / company / salesman filters), the tiles show No prior-period data with no green or red change — the tooltip still lists the compared dates and when data starts. Margin, Trends, Variance, and Mike's 360 keep YTD vs LYTD or LMTD (same calendar days last year; an open year stops at as-of today in America/New_York). Variance MoM is MTD versus last-month-to-date.",
        },
      ],
    },
    {
      id: "how-to-use",
      heading: "How to use the subtabs",
      blocks: [
        {
          type: "ol",
          items: [
            "Set Year, Month, Salesman, Branch, Product Line, and Price Group in Filters. Product Line and Price Group keep invoices that have at least one matching line.",
            "Start on Overview. Salesman & customer variance in the header jumps to Variance with filters kept.",
            "On Margin Report, read YTD/MTD cards, then Needs attention for the biggest GP$ drops versus LYTD or LMTD.",
            "On Trends, On Fire / Soft Spot need a comparable month last year. Customer Whales only show material swings.",
            "On Variance, pick MoM or YoY and Salesman or Customer. Type in Find customer (name or number) to jump the table instead of scrolling. Expand a Down row for product-line and product downs. Names open Mike's 360; Invoices opens Raw Data.",
            "On Top or Bottom Products/Customers, use the local Product Line / Price Group / Vendor or Category / State filters, then the rank toggles.",
            "On Freight, pick Freight eater, Customer freight eater, or Overall GP changes. MoM / YoY uses the same sidebar year/month window as Variance. Damage $ is freight cost minus billed, never below zero.",
            "On Margin Leak, pick Invoices, Customers, or House rollup. MoM / YoY uses the same sidebar year/month window as Freight and Variance. Formulas are printed on the page.",
            "Click a state or ship-via row for invoices in that slice.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Tap for raw data",
          text: "KPI cards say Tap for raw data. Charts say Click for raw data · right-click to open in a new tab. From an invoice row you can drill to lines; from a customer rollup you can drill to that account’s invoices.",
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
            "Edit, void, or reprice an invoice.",
            "Pick an arbitrary date range beyond Year + Month.",
            "Export from the Overview charts — export is on Raw Data.",
            "See Invoice Dash without the Invoice Dash grant. Ask Mike is a separate grant.",
            "Treat the Detail chart titled Invoice Forecast as Predict. That chart is booked monthly merchandise.",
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
              title: "YTD GP%",
              prompt: "What is YTD GP% on invoices?",
              why: "Invoice Overview KPIs for the current sidebar window.",
            },
            {
              title: "Merchandise and count",
              prompt: "What are merchandise dollars and invoice count for this window?",
              why: "Same cards as Total Revenue and Invoice Count.",
            },
            {
              title: "Margin drops",
              prompt: "Which customers and products have the biggest GP dollar drops versus last year?",
              why: "Margin Report → Needs attention.",
            },
            {
              title: "Variance",
              prompt: "Which salesmen are down month over month on merchandise dollars?",
              why: "Invoice Variance, MoM, group by Salesman.",
            },
            {
              title: "Freight eaters",
              prompt: "Where is freight eating GP this month?",
              why: "Invoice Freight → Freight eater, ranked by under-recovered freight $.",
            },
            {
              title: "Margin leak",
              prompt: "Where is margin leaking this month?",
              why: "Invoice Margin Leak → Invoices, ranked by freight + discount / misc + cost $.",
            },
          ],
        },
      ],
    },
    {
      id: "tips",
      heading: "Tips that save time",
      blocks: [
        {
          type: "ul",
          items: [
            "Set the sidebar window before you ask Mike or download Raw Data. He uses the same filters.",
            "Variance lists downs first. Use Find customer to search name or # — the box filters the table and the API. If you see “Showing the worst downs first…”, type a name or narrow Filters.",
            "A Down badge is red. Mix is still available on up or flat rows; downs stay highlighted.",
            "State color is log-scaled so smaller states stay visible next to a large one. Unknown ship-to can appear under the map.",
            "Source chips under a Mike answer that say Invoice Overview, Invoice Variance, Margin Report, Invoice Freight, or Invoice Margin Leak open those subtabs.",
            "Freight lists the worst under-recovery first. If the eater tables are empty, freight cost is likely blank — use Overall GP changes to still see billed vs cost.",
            "Margin Leak lists the worst total damage first. Cost shortfall is versus this window’s house GP%, not a made-up target.",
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
            "API Error — retry. If it repeats, clear Filters or pick a tighter year.",
            "No salesman sales / No monthly invoice data / No rows for this filter. — The window is empty, not broken. Widen year or clear product line.",
            "Freight eater is empty. — Under-recovery needs a freight cost above billed. Cost is often blank. Open Overall GP changes by freight to see billed vs cost for the window.",
            "Margin Leak is empty. — No freight under-recovery, misc credit, or below-house GP$ in the window. Widen Filters or switch to House rollup.",
            "Need a comparable month last year / Not enough months. — Trends headline cards need prior-year months to compare.",
            "Variance mix says Loading product mix… then errors. — Retry the expand. You can still open Invoices for that row.",
            "Export stops early. — Raw Data caps at a large row limit. Narrow the filter and export again.",
            "Tab missing. — Invoice Dash is a User Master grant. Ask a master user, then sign out and back in.",
          ],
        },
      ],
    },
  ],
};
