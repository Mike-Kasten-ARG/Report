import type { HelpArticle } from "../types";

export const AR_AP_DASH_ARTICLE: HelpArticle = {
  slug: "ar-ap-dash",
  title: "AR / AP Dash",
  summary:
    "Open and paid receivables and payables, overdue dollars, and frozen month-over-month snapshots. Chase work — letters, promises, task list — lives in Ask Mike Collections, not here.",
  sections: [
    {
      id: "what-it-is",
      heading: "What AR/AP Dash is",
      blocks: [
        {
          type: "p",
          text: "AR/AP Dash is the ledger view of open and paid invoices. Open it from AR/AP Dash. Landing page is AR Open Invoices. You can filter, drill, and export. You cannot print a letter or record a promise-to-pay here.",
        },
        {
          type: "ul",
          items: [
            "AR Open Invoices — Balance Due, Potential Discount, open count, Overdue Invoices, Overdue Invoice $, AR % Overdue. Page filters: Customer, Days open, Due date bucket.",
            "AR Paid Invoices — Invoices Paid, $ Paid, AR % Paid on Time, Discounts Applied, DPO.",
            "AR MoM — frozen AR KPI snapshots. Own Month selector. Prior months never recalculate.",
            "AP Open Invoices — same overdue trio for payables. Filters: Vendor, Days open, Due date bucket.",
            "AP Payments — Invoice Payments Made, Paid $ (one amount per check), Discount $, Average days to pay. Payment status: On Time / Late. Drilldown Applied $ is cash on that invoice; Check $ is the check total, shown once.",
            "AP MoM — same frozen-snapshot pattern for AP.",
            "What If — sidebar splits AR and AP. Click AR for collect outstanding / overdue, top overdue customers, on-time rate, and DSO prompts. Click AP for pay outstanding / overdue, capture or cut discounts, and days-to-pay prompts. Hypothetical dollars stay on What If pages.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Collections is a different product",
          text: "Aging worklists, letters, and broken promise-to-pay are Ask Mike Collections (logo menu). This dash answers how much is open or overdue. Morning Brief’s Overdue AR card still drills here.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use AR/AP Dash",
      blocks: [
        {
          type: "ul",
          items: [
            "You need open versus overdue dollars, or paid-on-time %.",
            "You want a customer or vendor export of open invoices.",
            "You want last month’s frozen KPIs on AR MoM / AP MoM — not a live recut of the sidebar month.",
            "Ask Mike for “How much AR is overdue versus AP overdue?” Open Collections when you need to chase.",
          ],
        },
      ],
    },
    {
      id: "filters",
      heading: "How filters apply",
      blocks: [
        {
          type: "ul",
          items: [
            "AR Open / Paid — sidebar year, month, salesman, and branch.",
            "AP Open / Payments — year, month, and branch. Salesman is ignored.",
            "Open invoices are a current position. Paid tabs follow the period.",
            "MoM tabs: Frozen KPIs captured on the 1st after nightly sync. Capture snapshot if the current month has none yet.",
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
            "Start on AR Open. Use Days open and Due date bucket, then Export CSV/Excel if you need the list.",
            "Click overdue charts or KPI cards for Raw Data. Morning Brief Open → on Overdue AR lands here with overdue in view.",
            "Use AP Open the same way for vendors.",
            "Use MoM when you need a month that must not move after the snapshot.",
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
            "Print or blast a collection letter, log a promise, or open the task calendar.",
            "Apply a cash receipt or void an invoice.",
            "Expect salesman to filter AP.",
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
              title: "AR versus AP",
              prompt: "How much AR is overdue versus AP overdue?",
              why: "Open receivables versus open payables — cash tied up versus cash you owe.",
            },
            {
              title: "Paid on time",
              prompt: "What percent of AR was paid on time, and how much discount did we take or give?",
              why: "AR Paid Invoices KPIs.",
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
            "No overdue invoices for this filter. — Widen Days open or clear Customer.",
            "MoM empty. — Capture snapshot for the current month, or pick a month that already has one.",
            "AP MoM Paid $ looks too high. — Snapshots frozen before the check-register fix may count a check once per invoice it paid. New captures count each check once. Stored months are not rewritten.",
            "Mike talks about letters or PTP. — Switch to Ask Mike Collections in the logo menu.",
            "Tab missing. — AR/AP Dash is a User Master grant.",
          ],
        },
      ],
    },
  ],
};
