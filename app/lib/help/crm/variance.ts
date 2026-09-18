import type { HelpArticle } from "../types";

export const CRM_VARIANCE_ARTICLE: HelpArticle = {
  slug: "variance",
  title: "Variance",
  summary:
    "On an account, see this customer’s YTD vs prior-year YTD from invoice lines — dollars, percent, and which SKUs or product lines are down.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Variance is",
      blocks: [
        {
          type: "p",
          text: "Variance is a block on the CRM account page and on opportunity detail (the same idea as Mike's 360 in Ask Mike BI). It compares this customer’s year-to-date invoice-line sales dollars to the same span last year. You see current, prior, $ variance, and % up / down / flat. Open Opps and the pipeline board show a compact Account YTD chip so “why this account is soft” sits next to the deal.",
        },
        {
          type: "p",
          text: "Two tables sit under the totals: products (SKU) and product lines. You can filter to down or up, sort, and page. This is not the Invoice Dash company rollup, not pipeline weighted $, and not Collections aging.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Needs an Inform customer link",
          text: "If the account is not linked to an Inform customer, the Variance block explains that YTD vs prior-year YTD cannot load. Customer 360 has the same requirement. Search and credit hold still work.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Variance",
      blocks: [
        {
          type: "ul",
          items: [
            "You are on an account or an opportunity and want “are they buying more or less than last year?”",
            "You are on Open Opps or the pipeline board and want softness without leaving the desk.",
            "A customer says volume is down and you need SKUs or lines to talk about.",
            "You already opened Customer 360 and want the same compare without leaving CRM.",
            "You are deciding whether to quote, call, or hand off — down SKUs are a conversation list.",
          ],
        },
        {
          type: "p",
          text: "Open Opps still owns the deal (amount, stage, close date). The softness chip is invoice history on that account, not weighted pipeline. Use Predict for slip / stall forecasts. Use Invoice Dash in Ask Mike BI for company-wide variance, not one account.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to read it",
      blocks: [
        {
          type: "ol",
          items: [
            "From Open Opps or the pipeline board, read the Account YTD chip on the row or card. Soft / Up / Flat loads after the list paints.",
            "Click the chip (or the opportunity name) when you need the full product and product-line tables.",
            "Or open Accounts, then click the account name, and scroll to Variance. Wait for “Loading variance” to finish.",
            "Read the four tiles: this period, prior-year period, $ variance, and up/down/flat %.",
            "Use the product table for SKUs they are down (or up) on; use the line table for product-line rollup.",
            "Filter tone (all / down / up) and sort columns. Open Customer 360 when you want the full BI desk.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Period labels",
          text: "The heading becomes YTD vs prior-year YTD (or MTD vs prior-year MTD) after load. Dates on the subtitle are the exact windows. Do not mix this with pipeline close dates.",
        },
      ],
    },
    {
      id: "what-the-numbers-are",
      heading: "What the numbers are",
      blocks: [
        {
          type: "ul",
          items: [
            "Source — invoice line extended dollars for this customer, not opportunity amount.",
            "YTD / MTD — this year through the as-of window; prior is the same calendar span last year.",
            "$ variance — this minus prior. Green is up, red is down.",
            "% variance — the same change as a percent. Flat is essentially unchanged.",
            "SKU / line tables — the same math, broken out so you can see where the drop or gain sits.",
          ],
        },
        {
          type: "p",
          text: "A down SKU is not a lost opportunity and not a forecast. It already invoiced (or failed to) in the books.",
        },
      ],
    },
    {
      id: "what-mike-can",
      heading: "What Mike can quote",
      blocks: [
        {
          type: "p",
          text: "Ask Mike CRM stays on CRM tools. He can open the account and talk credit hold, pipeline, and quotes. For a deep “why is this customer down on SKUs?” he will point you at this Variance block or Customer 360 in Ask Mike BI — he will not invent a GP% from CRM.",
        },
        {
          type: "ul",
          items: [
            "In CRM: “Is Acme on credit hold?” then open the account and read Variance yourself.",
            "In Ask Mike BI (Customer 360): “How healthy is this customer and what should I do next?”",
          ],
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Variance cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Load without an Inform customer link on the account.",
            "Show pipeline slip or quote expiry. That is Predict / Open Opps / Quotes.",
            "Replace Invoice Dash company mix or salesman scorecards.",
            "Edit invoices. It is a read of booked lines.",
            "Explain extract delay. If the books look a day behind, use Workspace → Data freshness, then retry.",
          ],
        },
      ],
    },
    {
      id: "when-to-escalate",
      heading: "When to escalate",
      blocks: [
        {
          type: "ul",
          items: [
            "Stay on Open Opps / the opportunity — you need softness next to the deal.",
            "Stay on the account — you need this customer’s YTD vs last year on the customer record.",
            "Open Customer 360 — you need the full health desk in Ask Mike BI.",
            "Open Invoice Dash — you need company or salesman variance, not one account.",
            "Ask the extract owner — Variance errors after the Inform link exists, or totals disagree with a known invoice.",
            "Ask a master user — every account Variance fails the same way.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "What not to escalate",
          text: "A quiet “needs Inform customer id” message is accurate. Linking that id is an extract / master-data job, not an Ask Mike retry.",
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
            "Filter the product table to Down before a recovery call.",
            "Use % and $ together — a huge % on a tiny SKU is not the same as a small % on their biggest line.",
            "Credit hold on the same page is the other half of the conversation.",
            "Past-due cash, letters, and promise-to-pay live in Ask Mike Collections — not on this account page.",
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
            "Block says it needs an Inform customer id. — Variance cannot run. Use Contacts and pipeline on this account until the link exists.",
            "Loading never finishes. — Refresh once. If it repeats, open Customer 360 in BI or ask a master user.",
            "Totals look unlike Invoice Dash. — This is one customer’s line dollars, not the company rollup.",
            "Tables are empty but tiles have numbers. — No SKU/line breakout for the filter (e.g. Down) in this window. Switch to All.",
            "Wrong customer. — Confirm the account name and tenant before you escalate.",
          ],
        },
      ],
    },
  ],
};
