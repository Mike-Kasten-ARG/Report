import type { HelpArticle } from "../types";

export const OPEN_ORDER_DASH_ARTICLE: HelpArticle = {
  slug: "open-order-dash",
  title: "Open Order Dash",
  summary:
    "Live open sales orders, expiring quotes, and customer backlog. Sidebar filters apply. Morning Brief’s aged orders and Quotes expiring cards drill here.",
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
            "Open Quotes — Quoted $, Quoted GP $ / %, quote counts, % Quotes Fulfilled / Expired / Open. Days until expiration: 7, 14, 30, 60, or expired.",
            "Customer Breakdown — ranked open-order and quote metrics by customer.",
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
            "You need backlog dollars, aged open orders, or quotes about to expire.",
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
            "On Open Quotes, set Days until expiration to match the Brief (14) or your own window.",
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
              title: "Expiring quotes",
              prompt: "Which quotes expire in the next 14 days, and what is quote conversion?",
              why: "Open Quotes — same window Morning Brief uses for Quotes expiring.",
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
            "Quote % looks impossible. — Check Days until expiration; Expired versus Open are different slices.",
            "Tab missing. — Open Order Dash is a User Master grant.",
          ],
        },
      ],
    },
  ],
};
