import type { HelpArticle } from "../types";

export const OPERATIONS_DASH_ARTICLE: HelpArticle = {
  slug: "operations-dash",
  title: "Operations Dash",
  summary:
    "Fill rate, backorders, writers, cycle times, and warehouse readiness. Sidebar year, month, salesman, branch, product line, and price group apply. Warehouse is the stock-versus-order read.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Operations Dash is",
      blocks: [
        {
          type: "p",
          text: "Operations Dash is fill, backorders, and warehouse flow. Open it from Operations Dash. Landing page title is Fill & Rates (nav label Overview). Page filters include Warehouse, Writer, and Month (that last one writes year + month back to the sidebar).",
        },
        {
          type: "ul",
          items: [
            "Overview (Fill & Rates) — Fill Rate and Backorder Rate for the MTD/YTD label, Avg Order Age. Fill = qty shipped ÷ qty ordered, clamped 0–100%.",
            "Backorders — Order Flow & Back Orders. Qty by warehouse and product, backorder rate by month, open backorder lines (oldest first; may truncate). This is invoiced-rate grain via /api/ops/backorders — not the live SO-line Backorder Report on Open Order Dash. Numbers will differ; this view stays as is.",
            "Writers — Writer Productivity: orders and lines by writer over time.",
            "Cycle Times — Invoice to ship/post typical days. Buckets: Same day, 1–3 days, 4–7 days, 8–30 days, Over 30. Outliers and monthly line counts.",
            "Warehouse — Warehouse Readiness: Fill from stock, Exception SKUs, On hand, Committed / On PO, warehouse heat, exception table (export).",
            "What If — under What If → Operations: eight prompts for fill rate, backorders, writers, invoice-to-ship delays, and warehouse exceptions. Hypothetical numbers stay on What If — they do not rewrite live operations. Invoice-to-ship does not move open-order aging.",
          ],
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
            "Morning Brief Needs attention pointed at Fill rate or Backorders.",
            "You need writer productivity or invoice-to-ship/post days — not invoice GP%.",
            "Ask Mike for fill and backorder rate; open Warehouse when you need the exception SKU export.",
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
            "Set Filters, then Warehouse / Writer if you need a tighter slice.",
            "Read Fill & Rates first. Chart skeletons while slices load are normal.",
            "Open Backorders for live SO lines. If the table says it is showing a subset, narrow warehouse.",
            "Use Warehouse for on-hand versus committed / on PO. Exception reasons are on the table, not in Ask Mike as a separate “reason code” file.",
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
            "Release a pick ticket or change a backorder in the ERP.",
            "Treat Warehouse on-hand as a year/month rewind — stock is a current snapshot, while fill rates follow the invoice and sales-order window.",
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
              title: "Fill rate",
              prompt: "What is fill rate and backorder rate for this window?",
              why: "Operations Overview — Fill & Rates.",
            },
            {
              title: "Backorders",
              prompt: "Where are backorders concentrated by warehouse and product?",
              why: "Backorders tab.",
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
            "Fill & Rates error banner. — Retry; confirm year/month. Then open Invoice Overview to confirm the tenant has shipments.",
            "Backorder table truncated. — Narrow warehouse or writer.",
            "Tab missing. — Operations Dash is a User Master grant.",
          ],
        },
      ],
    },
  ],
};
