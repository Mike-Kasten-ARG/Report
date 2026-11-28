import type { HelpArticle } from "../types";

export const INVENTORY_DASH_ARTICLE: HelpArticle = {
  slug: "inventory-dash",
  title: "Inventory Dash",
  summary:
    "On-hand value, shorts, GMROI and turns, as of the current inventory snapshot. Sidebar year and month are ignored on Overview, Value, GMROI, and Shorts. MoM is a frozen snapshot.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Inventory Dash is",
      blocks: [
        {
          type: "p",
          text: "Inventory Dash is the stock book. Open it from Inventory Dash. Landing page is Inventory (Overview). Year and month filters do not rewind stock. Product line, price group, warehouse, vendor, and rank still slice the page.",
        },
        {
          type: "ul",
          items: [
            "Overview — Total Value, Products, Total On Hand, 12-week demand window, GMROI (annualized), Inventory turns. Demand is actual invoice shipments, not a forecast.",
            "Value — on-hand dollars by rank, warehouse, line, and vendor.",
            "GMROI / Turns — GMROI, turns, gross margin %, days inventory, 12-week GMROI, Stock $, 12-week GP $, implied COGS. Export CSV/Excel.",
            "Inventory Shorts — What we do not have versus a 4-week peak-demand cover. SKUs at risk, $ of gap, Units short, A-item weeks of cover.",
            "MoM — frozen inventory KPI snapshots with its own Month picker — not the sidebar month.",
            "What If — under What If → Inventory: eight prompts for shortages, stock value, GMROI, and demand. Frozen MoM stays off those pages. Hypothetical stock stays on What If — it does not rewrite the snapshot.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "As-of, not a month ledger",
          text: "Position value and shorts do not rewind when you pick last March in Filters. Check Workspace → Data freshness for when this company’s data last landed. Morning Brief’s Inventory value card is this same current position.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use Inventory Dash",
      blocks: [
        {
          type: "ul",
          items: [
            "You need on-hand value, weeks of cover, shorts, or GMROI.",
            "Morning Brief Needs attention pointed at Inventory shorts.",
            "Ask Mike for value + shorts in one question. Open the dash to filter by Warehouse, Primary Vendor, or Rank and export.",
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
            "Leave Year/Month alone for stock questions — they do not apply. Use Product Line, Price Group, Product, Warehouse, rank, and vendor on the page.",
            "On Overview, read Shipped demand (last 12 weeks) and Weeks of cover. Progressive “Loading ranks…” is normal.",
            "On Shorts, use Shortage $ by vendor and Incoming vs gap. Export if you need the list.",
            "On GMROI / Turns, remember this is SKU/stock GMROI — not the GL company ratio.",
            "Use MoM only when you need a frozen month that must not move.",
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
            "Adjust on-hand, create a PO, or receive stock from this dash (Purchasing Dash is the PO book).",
            "Treat 12-week demand as Predict. Predict stockouts are labeled forecasts in Ask Mike Predict / Morning Brief.",
            "Compare Inventory GMROI to GL GMROI as if they were the same statistic.",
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
              title: "Value and shorts",
              prompt: "What is inventory value and which SKUs are short?",
              why: "Inventory Value plus Shorts, as of the current snapshot.",
            },
            {
              title: "GMROI",
              prompt: "What is inventory GMROI and turns on the Inventory Dash?",
              why: "GMROI / Turns — SKU and stock grain, not GL.",
            },
            {
              title: "Stockout forecast",
              prompt: "Which SKUs are forecast to stock out?",
              why: "Switch to Predict. Not the Shorts table — Shorts are a cover gap from the books.",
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
            "Value did not change after you picked a month. — Expected. Open Data freshness.",
            "Shorts empty. — No SKUs fail the 4-week cover rule in this slice. Clear vendor/rank.",
            "MoM has no snapshot. — Capture snapshot or pick a month that already has one.",
            "Tab missing. — Inventory Dash is a User Master grant.",
          ],
        },
      ],
    },
  ],
};
