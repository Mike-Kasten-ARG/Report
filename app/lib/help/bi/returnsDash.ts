import type { HelpArticle } from "../types";

export const RETURNS_DASH_ARTICLE: HelpArticle = {
  slug: "returns-dash",
  title: "Returns Dash",
  summary:
    "Return dollars, rate versus sales, lines, customers, and products. A return line is quantity shipped less than zero. There is no return-reason column in the books.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Returns Dash is",
      blocks: [
        {
          type: "p",
          text: "Returns Dash reads credit / return lines on invoices. Open it from Returns Dash in the sidebar. Landing page is Returns Overview. Sidebar year, month, salesman, branch, product line, and price group apply. Each subtab also has Customer and Product filters.",
        },
        {
          type: "ul",
          items: [
            "Overview — Return $, % of sales, Return lines, Return qty, Return GP $, Gross sales $, plus last-12-month compare and top customers/products.",
            "Lines — invoice-level return rows with Search and Sort (Date, Return $, Abs qty, Customer, Product, GP $).",
            "Customers — top return $ and highest return rate versus that account’s own sales.",
            "Products — same pattern for SKUs, including description and product line.",
            "What If — under What If → Returns: reduce total returns by X%, top 5 returned products improve X%, every customer below X% return rate, a named company to the company average, worst-branch returns drop X%, and returns increase X% next quarter. Those rebuild Overview, Lines, Customers, and Products. Gross sales stay.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "No return reason",
          text: "The source books do not carry a return-reason column. Mike will not invent one. Ask why a SKU is coming back in the warehouse, not in this dash.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use Returns Dash",
      blocks: [
        {
          type: "ul",
          items: [
            "You need return $ versus sales, or which accounts and SKUs are rising versus the prior period.",
            "You want the line list or an Excel export of return lines.",
            "Ask Mike first for a top-customer / top-product read. Open the dash to sort and export.",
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
            "Set Filters, then open Overview. The subtitle shows As of {date}.",
            "Use Needs attention when accounts or SKUs are rising versus the prior period. Empty copy: No accounts or SKUs with rising returns vs the prior period.",
            "Open Lines to search invoice, customer, or product. Invoice # opens Invoice Dash Raw Data.",
            "Click a customer or product bar/row for raw return lines and Excel export.",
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
            "Authorize an RMA or change inventory from this dash.",
            "Filter by return reason.",
            "See returns without the Returns Dash grant.",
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
              title: "Return rate",
              prompt: "What are return dollars and return percent of sales for this window?",
              why: "Returns Overview KPIs.",
            },
            {
              title: "Who is returning",
              prompt: "Which customers and products have the most return dollars?",
              why: "Same charts as Overview and the Customers / Products tabs.",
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
            "No return lines for this filter. — Widen year or clear Customer / Product.",
            "API Error — retry; then open Invoice Overview to confirm the tenant has invoices at all.",
            "Mike says he does not have return reasons. — Believe him. That column is not in the dash.",
          ],
        },
      ],
    },
  ],
};
