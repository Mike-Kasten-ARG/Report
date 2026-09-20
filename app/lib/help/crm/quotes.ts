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
          text: "Quotes is the tenant warehouse quote book. Each row is an Inform quote header (quote # = order_num) with status and $ only — open, expired, or converted plus ord_val. The Quote → order strip counts converted quotes, conversion rate, median days to convert, expired (lost on this book), and booked SO $ vs quote $ when the extract is present. Click the quote number for lines. Converted quotes deep-link the booked sales order.",
        },
        {
          type: "p",
          text: "Status comes from the warehouse, not a CRM editor. Converted means a row exists on nte_quotes_converted for that tenant and quote #. Expired is an E in all_status, but only when the quote is not converted. The converted table always wins.",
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
            "If status is converted, open the booked SO number for the read-only nte_so_h / nte_so_d view.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Warehouse is the book",
          text: "CRM does not write Inform quotes. Opportunity “Add quote” still stores a pipeline note on crm_quotes; the Quotes list is nte_quotes_h truth.",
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
            "Quote # — Inform order_num.",
            "Status and $ only — open / expired / converted plus ord_val.",
            "Status — open, expired, or converted.",
            "Conversion rate — converted ÷ all warehouse quotes. Closed win is converted ÷ (converted + expired).",
            "Time to convert — median days from quote_date to nte_quotes_converted.entry_date. Missing dates stay blank.",
            "Lost / expired — warehouse E in all_status. Inform has no lost letter.",
            "Order $ vs quote $ — nte_so_h.ord_val when the booked SO is still on the extract. Missing extract is not $0.",
            "Account — existing nte_customer joined on cust_num. No forked customer master.",
            "Booked SO — nte_quotes_converted.order_num when converted. Entry date is text MM/DD/YYYY.",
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
            "Change nte_quotes_* or nte_so_* columns.",
            "Read the empty uuid quotes_header / quotes_converted / quotes_detail tables. Those are ignored.",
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
            "Converted wins even when all_status still looks like an open quote.",
            "If the booked SO is gone from the open extract, the conversion still stands — the SO number stays on the quote.",
            "Home Quotes count is warehouse headers, not crm_quotes notes.",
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
            "Account is missing. — cust_num did not match nte_customer.inform_customer_id / account_number.",
            "SO page says the extract is gone. — The order invoiced or left nte_so_h. Conversion is still true.",
            "This is not a CRM-typed quote. — Opportunity Add quote is a pipeline note. This page is Inform quote truth.",
          ],
        },
      ],
    },
  ],
};
