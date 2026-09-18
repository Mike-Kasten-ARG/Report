import type { HelpArticle } from "../types";

export const MIKES_360_ARTICLE: HelpArticle = {
  slug: "mikes-360",
  title: "Mike's 360",
  summary:
    "One customer, vendor, salesman, SKU, or product line assembled from the dashes you already have — plus an Ask Mike Summary and a next step. Numbers are not invented.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Mike's 360 is",
      blocks: [
        {
          type: "p",
          text: "Mike's 360 Data is the sidebar section for a single-entity read. Landing page is Customer 360. Every page repeats the rule: numbers are assembled from tenant dashes you already have — not invented. The pink Ask Mike Summary at the top is the narrative; the sections below are the books.",
        },
        {
          type: "ul",
          items: [
            "Customer 360 — invoices, AR, open orders, quotes, variance, and the Customer Scorecard.",
            "Vendor 360 — open POs, receipts, late inbound, AP, sell-through, and the Vendor Scorecard.",
            "Salesman 360 — invoices, Sales Scorecard letter, customer list, open orders, quotes, margin.",
            "Product 360 — one SKU: invoices, margin, inventory, shorts, GMROI, returns, open orders. No product scorecard.",
            "Product Line 360 — one line: top SKUs, margin, inventory, GMROI, shorts, returns. No product-line scorecard.",
          ],
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open a 360",
      blocks: [
        {
          type: "ul",
          items: [
            "A Morning Brief or scorecard row is about one account, vendor, rep, or SKU and you want the next step.",
            "You already selected a customer, vendor, or product on another page — Ask Mike prefers that entity.",
            "You need health, risks, and recommended actions in one place.",
            "Stay on the scorecard when you only need the ring and Dig in. Stay on the dash when you need the full export.",
          ],
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to pick an entity",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Mike's 360 Data and pick the subtab.",
            "Use the chooser: Customer, Vendor, Salesman, Product / SKU, or Product line. The URL keeps customer, vendor, salesman, product (or prod), or productLine.",
            "Empty states: Choose a customer / vendor / salesman / product to open the 360. Product Line also says Sidebar has more than one product line. Pick a single line to open the 360.",
            "Identity links jump to the related dash (Invoices, Open AR, Open POs, Inventory Dash, Margin Report, and so on).",
            "Use Ask Mike a follow-up chips if you have Ask Mike access. Those questions are already grounded.",
          ],
        },
      ],
    },
    {
      id: "ask-mike-summary",
      heading: "Ask Mike Summary",
      blocks: [
        {
          type: "p",
          text: "The default prompt is “How healthy is {name}, and what should I do next?” Health chips include Healthy, Mixed, Unscored, At risk, Strained, and Needs attention. A grade chip links to the matching scorecard — or Inventory Dash / Margin Report when there is no scorecard.",
        },
        {
          type: "ul",
          items: [
            "Customer chips: Score and rank · AR overdue · Orders and quotes · What to do next.",
            "Vendor chips: Score and rank · Open POs and late inbound · AP overdue · What to do next.",
            "Salesman chips: Score and grade · Top customers · Orders and quotes · What to do next.",
            "Product chips: Sales vs last year · Inventory and shorts · Orders and invoices.",
            "Product Line chips: Line health · Top SKUs · Inventory.",
            "Source chips under the brief (from Customer Scorecard, and so on) open the dash that produced the number.",
            "If credentials are down you may see Rule-based read while Ask Mike credentials are unavailable. The sections below still load.",
          ],
        },
      ],
    },
    {
      id: "what-each-shows",
      heading: "What each 360 shows",
      blocks: [
        {
          type: "p",
          text: "Customer: Identity (customer #, branch, salesman), Sales & GP (YTD, LYTD, scorecard rank), Variance (products and product lines they are down on — LINE.EXT, downs first), Open AR aging, recent invoices, open orders, quotes, scorecard drivers (Dragging / Lifting the mix).",
        },
        {
          type: "p",
          text: "Vendor: Open POs, Receipts YTD, Late inbound, Open AP / overdue, YTD sell-through and Fill %, returns note, scorecard drivers.",
        },
        {
          type: "p",
          text: "Salesman: YTD/LYTD sales and GP, Sales Scorecard letter, monthly billed, active customers, open orders, quotes, open AR, top customers, margin signals. Orders and quotes match salesman code, not always the display name.",
        },
        {
          type: "p",
          text: "Product: YTD sales/GP/units, stock value, GMROI and turns, short $, returns, top customers, stock by warehouse. The letter is a sales-only mix grade, not a peer rank.",
        },
        {
          type: "p",
          text: "Product Line: billed SKUs, stock, GMROI, shorts, returns, top SKUs and customers, low GMROI SKUs. The UI says there is no product-line scorecard — the letter is a mix grade versus last year.",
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
            "Edit the customer, vendor, SKU, or a CRM contact from the 360.",
            "Open a 360 for two product lines at once.",
            "Expect a Product or Product Line scorecard — those do not exist.",
            "Treat Unscored or a rule-based read as a booked letter grade.",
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
              title: "Customer health",
              prompt: "How healthy is this customer and what should I do next?",
              why: "Uses the customer already selected, or the name you type.",
            },
            {
              title: "Vendor next step",
              prompt: "How healthy is this vendor, and should I chase late inbound or AP first?",
              why: "Vendor 360 — POs, late inbound, and open AP together.",
            },
            {
              title: "Salesman book",
              prompt: "How healthy is this salesman and which customers need attention?",
              why: "Salesman 360 plus top customers.",
            },
            {
              title: "SKU cover",
              prompt: "How healthy is this product — sales versus last year, shorts, and GMROI?",
              why: "Product 360. No scorecard; Inventory Dash is the grade link.",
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
            "Typical path: Filters → Scorecard rank → 360 for one entity → Ask Mike a follow-up → dash export if you still need the table.",
            "Customer Variance filter chips: All / Down / Up. Click headers to sort. Top downs first.",
            "Scorecard drivers on the 360 match Dig in on the scorecard page.",
            "Product Line 360 needs a single line in the chooser even if the sidebar has several lines selected.",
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
            "360 section missing. — Mike's 360 Data is a User Master grant.",
            "Choose a … to open the 360. — The chooser is empty or cleared. Pick an entity.",
            "Mike is still reading this account from the tenant dashes. — Wait for the summary; the KPI sections may already be up.",
            "Follow-up chips missing. — Ask Mike grant is required for those pills. Identity links still work.",
            "No scorecard drivers in this filter. — The scorecard payload is empty; widen year or open the dash.",
          ],
        },
      ],
    },
  ],
};
