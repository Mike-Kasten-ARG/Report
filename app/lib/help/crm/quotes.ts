import type { HelpArticle } from "../types";

export const CRM_QUOTES_ARTICLE: HelpArticle = {
  slug: "quotes",
  title: "Quotes",
  summary:
    "Warehouse quotes with open / expired / converted truth, quote→order conversion KPIs, dollars, and a read-only deep-link to the booked sales order.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Quotes is",
      blocks: [
        {
          type: "p",
          text: "Quotes is the tenant warehouse quote book. Each row is a warehouse quote header (quote #) with status and $ only — open, expired, or converted plus quote dollars. The Quote → order strip counts converted quotes, conversion rate, median days to convert, expired (lost on this book), and booked SO $ vs quote $ when the extract is present. Click the quote number for lines. Converted quotes deep-link the booked sales order.",
        },
        {
          type: "p",
          text: "Status comes from the warehouse, not a CRM editor. Converted means a booked sales order is linked for that tenant and quote # — converted always wins. Otherwise a quote is expired if its valid-until date is a real calendar date before today (US Eastern). A warehouse E flag does not expire a quote whose valid-until is today or later — same rule as BI Quotes. Invalid or empty dates stay open. Everything else is open.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Quotes is not a header tab",
          text: "Open Quotes from Home (Review quotes / Quotes tile), from Pipeline (Quotes link), or from a quote’s booked-SO link. The CRM header stays on Pipeline for deal work."
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Quotes",
      blocks: [
        {
          type: "ul",
          items: [
            "You need every quote that is still open, or which ones expired or converted.",
            "You want conversion rate, time to convert, expired/lost, or actual order $ vs quote $.",
            "You have a quote number and need the account, dollars, and booked SO behind it.",
            "You are about to call on open $ — Ask Mike’s “quotes out” starter is this list.",
            "A quote converted and you need the read-only sales order.",
          ],
        },
        {
          type: "p",
          text: "Use Predict when you want expiry risk with confidence — that is a forecast, not the derived status. Use Open Opps when you care about weighted pipeline, not warehouse quote numbers.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to find a quote and the booked SO",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Quotes from Home or from Pipeline → Quotes.",
            "Filter All / open / expired / converted. Search quote #, customer, cust #, or booked SO.",
            "Click the quote number for header dollars and lines. Account names go to the account page.",
            "If status is converted, open the booked SO number for the read-only sales-order view.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Warehouse is the book",
          text: "CRM does not write warehouse quotes. Opportunity “Add quote” still stores a pipeline note; the Quotes list is warehouse quote truth.",
        },
      ],
    },
    {
      id: "fields",
      heading: "Fields that matter",
      blocks: [
        {
          type: "ul",
          items: [
            "Quote # — warehouse quote number.",
            "Status and $ only — open / expired / converted plus quote dollars.",
            "Status — open, expired, or converted.",
            "Conversion rate — converted ÷ all warehouse quotes. Closed win is converted ÷ (converted + expired).",
            "Time to convert — median days from quote date to conversion date. Missing dates stay blank.",
            "Lost / expired — valid-until before today (US Eastern). Converted still wins. An E flag with a future valid-until stays open, matching BI. Invalid dates stay open. There is no separate lost letter.",
            "Order $ vs quote $ — booked sales-order dollars when the SO is still on the extract. Missing extract is not $0.",
            "Account — the matching customer on this book.",
            "Booked SO — the converted sales-order number. Entry date is month/day/year.",
          ],
        },
      ],
    },
    {
      id: "what-mike-can",
      heading: "What Mike can quote",
      blocks: [
        {
          type: "ul",
          items: [
            "Strong: “What quotes are open, and which converted?”",
            "Strong: “What is our quote-to-order conversion rate, time to convert, and expired quotes?”",
            "Strong: “Find quote Q057475.”",
            "Weaker: “What’s out?” — say quotes if you mean this list, or open opps if you mean the pipeline.",
          ],
        },
        {
          type: "p",
          text: "Mike counts warehouse quotes, sums open $, names converted SO numbers, and quotes conversion rate, days to convert, expired, and SO $ vs quote $ when those numbers exist. He quotes status and $ only. He does not issue a PDF or edit Inform quotes. A blank rate or day count means the book or dates are missing — not a silent zero.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Quotes cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Print or email the quote.",
            "Mark the opportunity Won. Do that on the open list or the opportunity stage control.",
            "Edit warehouse quote or sales-order columns.",
            "Invent quotes that are not on the warehouse book.",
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
            "Stay on Quotes — you need the book, a number, or conversion truth.",
            "Open the booked SO — the quote converted and you need the order.",
            "Open the opportunity — you need to work the deal, not the warehouse quote.",
            "Ask the extract owner — a quote that exists in Inform never appears here.",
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
            "Filter Open first. Expired and converted bury the live book.",
            "Converted wins even when the warehouse status still looks open.",
            "A quote can be expired even when the warehouse status still looks open, if valid-until is in the past.",
            "If the booked SO is gone from the open extract, the conversion still stands — the SO number stays on the quote.",
            "Home Quotes count is warehouse headers, not pipeline notes.",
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
            "List is empty. — No warehouse quotes for this tenant, or search / status is too tight. Clear filters.",
            "Account is missing. — The quote’s customer number did not match an account on this book.",
            "SO page says the extract is gone. — The order invoiced or left the open extract. Conversion is still true.",
            "This is not a CRM-typed quote. — Opportunity Add quote is a pipeline note. This page is Inform quote truth.",
          ],
        },
      ],
    },
  ],
};
