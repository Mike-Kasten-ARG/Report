import type { HelpArticle } from "../types";

export const CRM_QUOTES_ARTICLE: HelpArticle = {
  slug: "quotes",
  title: "Quotes",
  summary:
    "Quotes on opportunities — number, amount, status, and valid-until. Search the book, then open the deal to add or edit a quote.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Quotes is",
      blocks: [
        {
          type: "p",
          text: "Quotes is the tenant-wide list of quotes tied to opportunities. Each row shows quote number (or name), the opportunity, the account, amount, status, and valid-until. Click the opportunity name to work the deal.",
        },
        {
          type: "p",
          text: "A quote is not an opportunity and not an invoice. The opportunity is the deal (Lead / Quote / Won / Lost). The quote is the paper on that deal. Home’s Quotes KPI is a count of quotes in this book.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Quotes is not a header tab",
          text: "Open Quotes from Home (Review quotes / Quotes tile), from Opportunities (Quotes link), or from an opportunity’s quote editor. The CRM header stays on Opportunities for pipeline work.",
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
            "You need every quote that is still out, or which ones expire soon.",
            "You have a quote number and need the deal and account behind it.",
            "You are about to call on valid-until dates — Ask Mike’s “quotes out” starter is this list.",
            "You already have the opportunity open and need to add or edit a quote on that deal.",
          ],
        },
        {
          type: "p",
          text: "Use Predict when you want expiry risk with confidence — that is a forecast, not the valid-until column itself. Use Open Opps when you care about weighted pipeline, not individual quote numbers.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to find and edit a quote",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Quotes from Home or from Opportunities → Quotes.",
            "Search quote number, opportunity, or account. Clear returns the full book.",
            "Click the opportunity name to open the deal. Account names go to the account page.",
            "On the opportunity, use the quote editor to add or change: quote number, name, amount, status (starts Open), valid-until, and notes.",
            "Save. The Quotes list and the opportunity’s quote count update after refresh.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Create from the deal",
          text: "There is no blank “new quote” on the list page. Open (or create) the opportunity first, then add the quote there so it stays attached to the deal and account.",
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
            "Quote number / name — what you say on the phone.",
            "Amount — dollars on the quote. This can differ from the opportunity amount.",
            "Status — typically Open until you close the deal.",
            "Valid until — the date Ask Mike treats as “expiring soon” (about the next 14 days) and Predict uses for expiry risk.",
            "Opportunity / account — where to go next.",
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
            "Strong: “What quotes are open, and which are expiring soon?”",
            "Strong: “Find quote Q-1042.”",
            "Weaker: “What’s out?” — say quotes if you mean this list, or open opps if you mean the pipeline.",
          ],
        },
        {
          type: "p",
          text: "Mike counts quotes, sums amount, and flags valid-until in the near window. He does not issue a PDF, email the customer, or treat an expiry forecast as “the quote already died.”",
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
            "Print or email the quote. CRM stores the book; your quoting tool outside this list still sends the paper.",
            "Mark the opportunity Won. Do that on the open list or the opportunity stage control.",
            "Create a quote with no opportunity. Attach it to a deal.",
            "Show BI open-order quotes from the ERP open-order dash. Those live in Ask Mike BI.",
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
            "Stay on Quotes — you need the book, a number, or valid-until.",
            "Open the opportunity — you need to add, edit, or close the deal.",
            "Use Predict — you want labeled expiry risk and one action.",
            "Ask a master user — you cannot save a quote on a deal you can otherwise edit.",
            "Ask the extract / quoting owner — a quote that exists in the ERP never appears here (this book is CRM quotes, not the BI open-order dash).",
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
            "Put a valid-until on every open quote. “Expiring soon” and Predict both need it.",
            "If the opportunity is still Lead, moving it to Quote when the paper goes out keeps the dash honest.",
            "Ask Mike’s Quotes out starter is this list.",
            "Home Quotes count is rows in this book, not open $ on the pipeline.",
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
            "List is empty. — No quotes on this tenant, or search is too tight. Clear search.",
            "I cannot add a quote on the list. — Open the opportunity; the editor is there.",
            "Save failed. — Stay on the opportunity, read the error, and retry. You need CRM access and a live deal id.",
            "Mike says nothing is expiring. — Valid-until is blank or outside the near window. That is correct, not a miss.",
            "This is not the ERP quote I expected. — Open Ask Mike BI Open Order Dash for extract quotes; this page is Ask Mike CRM quotes.",
          ],
        },
      ],
    },
  ],
};
