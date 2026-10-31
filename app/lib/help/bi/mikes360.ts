import type { HelpArticle } from "../types";

const FAMILY_NOTE =
  "Mike's 360 Data is the sidebar family. Numbers are assembled from tenant dashes you already have — not invented. The pink Ask Mike Summary is the narrative; the sections below are the books.";

export const CUSTOMER_360_ARTICLE: HelpArticle = {
  slug: "customer-360",
  title: "Customer 360",
  summary:
    "One account — invoices, AR, open orders, quotes, variance, and the Customer Scorecard — plus an Ask Mike Summary and a next step.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Customer 360 is",
      blocks: [
        {
          type: "p",
          text: FAMILY_NOTE + " Open Mike's 360 Data → Customer 360 (/mikes-360/customer). This is the default 360 landing page.",
        },
        {
          type: "p",
          text: "In-app blurb: one account, assembled from the tenant dashes you already have — invoices, AR, open orders, quotes, and the customer scorecard. Identity shows customer #, branch, and salesman. Quick links: Invoices · Open AR · Open orders · Quotes · Scorecard.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Peer letter, not the sales book",
          text: "The grade chip is the Customer Scorecard peer letter (A = Top of the peer book through F = Well behind peers). It is not the Sales Scorecard YoY letter. Unscored means there is no peer score in this filter.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Customer 360",
      blocks: [
        {
          type: "ul",
          items: [
            "A Morning Brief card, Invoice Variance row, or Customer Scorecard is about one account and you want the next step.",
            "You already have a customer selected — Ask Mike prefers that entity.",
            "You need AR, orders, quotes, and product/line downs in one place.",
            "Stay on the scorecard for the ring and Dig in only. Stay on Invoice / AR Dash to export the full table.",
          ],
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to pick a customer",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Customer 360. Search customer # or name first. Each result is one row: # plus name. The URL keeps ?customer=.",
            "Empty state: Recent, Favorites, and Top accounts. The list is virtualized — it does not render the full customer universe. Search a customer # or name to open the 360.",
            "Set sidebar Year, Month, Salesman, and Branch first — the score and variance follow that window.",
            "Use Ask Mike a follow-up chips if you have the Ask Mike grant.",
          ],
        },
      ],
    },
    {
      id: "what-it-shows",
      heading: "What you will see",
      blocks: [
        {
          type: "ul",
          items: [
            "Ask Mike Summary — default prompt “How healthy is {name}, and what should I do next?” Health chips: Healthy, Mixed, Unscored, At risk, Strained, Needs attention.",
            "Follow-up chips: Score and rank · AR overdue · Orders and quotes · What to do next.",
            "Sales & GP — YTD sales (trend vs LYTD), LYTD sales, and YTD GP all use the same calendar YTD window (Jan 1 through as-of, or the matching prior-year span for LYTD). Invoice counts on those cards match that window. Each card drills to invoices with explicit from/to dates so the drill total equals the card. Scorecard rank still follows the sidebar year range.",
            "Variance — current vs prior-year window. Product and product-line lists. Filter chips All / Down / Up retitle the list (Products they are up on, Top ups first, and the down equivalents). Columns: SKU, Line, $ var, % var. Footnote follows the chip, or the column you sorted.",
            "Charts — YTD vs LYTD and Open AR aging.",
            "Open AR · Overdue · Open orders · Quotes outstanding.",
            "Tables — recent invoices, open orders, quotes, scorecard drivers (Dragging the mix / Lifting the mix).",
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
            "Edit the customer, a CRM contact, or an invoice.",
            "Print a collections letter — that is Ask Mike Collections.",
            "Treat a rule-based read as a booked letter when credentials are down.",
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
              title: "Score and AR",
              prompt: "What is this customer's scorecard rank, and how much AR is overdue?",
              why: "Score and rank + AR overdue chips.",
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
            "Typical path: Filters → Customer Scorecard → Customer 360 → Ask Mike a follow-up → Invoice or AR export if you still need the list.",
            "Variance downs first. Click headers to sort.",
            "Scorecard drivers here match Dig in on the Customer Scorecard.",
            "Sibling 360s: Vendor, Salesman, Product, Product Line — same family, different chooser.",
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
            "Choose a customer to open the 360. — Pick an account in the chooser.",
            "Follow-up chips missing. — Need the Ask Mike grant. Identity links still work.",
            "No scorecard drivers in this filter. — Widen year or open the Customer Scorecard.",
            "Mike is still reading this account from the tenant dashes. — KPI sections may already be up.",
          ],
        },
      ],
    },
  ],
};

export const VENDOR_360_ARTICLE: HelpArticle = {
  slug: "vendor-360",
  title: "Vendor 360",
  summary:
    "One supplier — open POs, receipts, late inbound, AP, sell-through, and the Vendor Scorecard — plus an Ask Mike Summary and a next step.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Vendor 360 is",
      blocks: [
        {
          type: "p",
          text: FAMILY_NOTE + " Open Mike's 360 Data → Vendor 360 (/mikes-360/vendor).",
        },
        {
          type: "p",
          text: "In-app blurb: one supplier — open POs, receipts, late inbound, AP, and the vendor scorecard. Identity links: Open POs · Receipts · Late inbound · Open AP · Scorecard.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Vendor 360",
      blocks: [
        {
          type: "ul",
          items: [
            "Morning Brief or Purchasing pointed at late inbound or a vendor you already selected.",
            "You want fill, returns, open AP, and POs in one read before you open Purchasing or AP Open.",
            "Stay on Vendor Scorecard for peer rank only. Stay on Purchasing Dash for the full PO table.",
          ],
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to pick a vendor",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Vendor 360. Use the vendor chooser. The URL keeps ?vendor=.",
            "Empty state: Choose a vendor to open the 360.",
            "Branch applies on purchasing/AP. Salesman does not cut the PO book.",
            "Follow-up chips need the Ask Mike grant.",
          ],
        },
      ],
    },
    {
      id: "what-it-shows",
      heading: "What you will see",
      blocks: [
        {
          type: "ul",
          items: [
            "Ask Mike Summary — “How healthy is {name}, and what should I do next?” Grade chip: Open Vendor Scorecard.",
            "Follow-up chips: Score and rank · Open POs and late inbound · AP overdue · What to do next.",
            "Purchasing — Open POs, Receipts YTD, Late inbound, YTD ordered.",
            "AP — Open AP, Overdue, Open discount, Overdue invoices.",
            "Scorecard sell-through — YTD / LYTD, YTD GP, Fill %, optional Returns % note.",
            "Charts — YTD vs LYTD sell-through, Open AP aging.",
            "Tables — Open POs, Receipts, Late inbound, Open AP, scorecard drivers.",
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
            "Create or receive a PO, or apply an AP payment.",
            "Filter this 360 by salesman the way Invoice Dash does.",
            "Treat sell-through as on-hand inventory — Inventory Dash is stock.",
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
              title: "Vendor next step",
              prompt: "How healthy is this vendor, and should I chase late inbound or AP first?",
              why: "Vendor 360 — POs, late inbound, and open AP together.",
            },
            {
              title: "Fill and returns",
              prompt: "What is this vendor's fill rate and return health versus peers?",
              why: "Vendor Scorecard metrics embedded on the 360.",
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
            "Late inbound on the 360 is the same exception Morning Brief can raise.",
            "Click Open POs or Late inbound identity links when you need the sortable Purchasing table.",
            "Sibling 360s live under the same Mike's 360 Data grant.",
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
            "Choose a vendor to open the 360. — Pick a supplier.",
            "No vendors in this filter (from a scorecard hop). — Clear product line or widen year, then return.",
            "Follow-up chips missing. — Ask Mike grant.",
            "360 section missing. — Mike's 360 Data grant.",
          ],
        },
      ],
    },
  ],
};

export const SALESMAN_360_ARTICLE: HelpArticle = {
  slug: "salesman-360",
  title: "Salesman 360",
  summary:
    "One salesman — invoices, the Sales Scorecard letter, customers, open orders, quotes, and margin. Peer rank lives on Salesperson Scorecard, not here.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Salesman 360 is",
      blocks: [
        {
          type: "p",
          text: FAMILY_NOTE + " Open Mike's 360 Data → Salesman 360 (/mikes-360/salesman).",
        },
        {
          type: "p",
          text: "In-app blurb: one salesman — invoices, sales scorecard, customer scorecard, open orders, quotes, and margin. Identity links: Invoice Dash · Sales scorecard · Customer scorecard · Margin · Open orders · Quotes.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Sales letter, not peer rank",
          text: "The grade chip is the Sales Scorecard YoY letter for that rep’s filter (Open Sales Scorecard). To rank one person against other salespeople, use Salesperson Scorecard. Those are different grades.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Salesman 360",
      blocks: [
        {
          type: "ul",
          items: [
            "A salesman is already in Filters or you clicked through from Salesperson Scorecard Dig in.",
            "You want top customers, open orders, and quotes with the YoY letter.",
            "Stay on Invoice Variance for the full downs table. Stay on Salesperson Scorecard for peer rank.",
          ],
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to pick a salesman",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Salesman 360. Chooser label is Salesman. The URL keeps ?salesman=.",
            "Empty state: Choose a salesman to open the 360.",
            "Sidebar salesman pre-fills when you arrive from Filters. Linking to this 360 from the rail omits a conflicting salesman param so the chooser can own it.",
            "Follow-up chips: Score and grade · Top customers · Orders and quotes · What to do next.",
          ],
        },
      ],
    },
    {
      id: "what-it-shows",
      heading: "What you will see",
      blocks: [
        {
          type: "ul",
          items: [
            "Sales & GP — YTD, LYTD, YTD GP, Sales scorecard letter.",
            "Charts — YTD vs LYTD (Sales + GP), Monthly billed.",
            "Book & pipeline — Active customers, Open orders, Quotes outstanding, Open AR.",
            "Tables — Top customers (links to customer scorecard), Margin signals, recent invoices, open orders, quotes, scorecard drivers.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Name versus code",
          text: "Orders and quotes match salesman code, not always the display name. If the book looks thin, confirm the code on Invoice Dash Filters.",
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
            "Change a commission plan.",
            "Edit a CRM opportunity.",
            "Treat this letter as Salesperson Scorecard peer rank.",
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
              title: "Salesman book",
              prompt: "How healthy is this salesman and which customers need attention?",
              why: "Salesman 360 plus top customers.",
            },
            {
              title: "Score and grade",
              prompt: "What is this salesman's Sales Scorecard grade versus last year?",
              why: "YoY letter on the 360 — not the salesperson peer rank.",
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
            "Top customer rows open Customer Scorecard / Customer 360 for the account.",
            "Use Salesperson Scorecard when the question is “versus other reps,” not “versus last year.”",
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
            "Choose a salesman to open the 360. — Pick a rep.",
            "Orders/quotes look empty but invoices do not. — Name versus slsman code.",
            "360 section missing. — Mike's 360 Data grant.",
          ],
        },
      ],
    },
  ],
};

export const PRODUCT_360_ARTICLE: HelpArticle = {
  slug: "product-360",
  title: "Product 360",
  summary:
    "One SKU — invoices, margin, inventory, shorts, GMROI, returns, and open orders. There is no product scorecard. The letter is a sales mix grade.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Product 360 is",
      blocks: [
        {
          type: "p",
          text: FAMILY_NOTE + " Open Mike's 360 Data → Product 360 (/mikes-360/product).",
        },
        {
          type: "p",
          text: "In-app blurb: one SKU — invoices, margin, inventory, shorts, GMROI, returns, and open orders. Identity: SKU · Line · Price group · Vendor. The grade chip links to Open Inventory Dash.",
        },
        {
          type: "callout",
          tone: "note",
          title: "No product scorecard",
          text: "The letter is a sales-only mix grade, not a peer rank. Do not compare it to Customer or Vendor 0–100 scores.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Product 360",
      blocks: [
        {
          type: "ul",
          items: [
            "Invoice Variance or Margin Report pointed at a SKU.",
            "You want sales vs last year together with shorts and GMROI.",
            "Stay on Inventory Shorts for the full gap export. Stay on Predict for labeled stockout forecasts.",
          ],
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to pick a SKU",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Product 360. Chooser label is Product / SKU. URL keeps product= (also accepts prod).",
            "Empty state: Choose a product to open the 360.",
            "Sidebar product line and price group can further slice the page.",
            "Follow-up chips: Sales vs last year · Inventory and shorts · Orders and invoices.",
          ],
        },
      ],
    },
    {
      id: "what-it-shows",
      heading: "What you will see",
      blocks: [
        {
          type: "ul",
          items: [
            "Sales & GP — YTD sales, LYTD, YTD GP, Units YTD.",
            "Charts — YTD vs LYTD, Monthly billed.",
            "Inventory & margin — Stock value, GMROI (Turns), Short $, Returns.",
            "Tables — Top customers, Stock by warehouse, recent invoices, open orders.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "As-of stock",
          text: "On-hand and shorts are as of the current inventory snapshot. Year/month in Filters do not rewind inventory. Sales cards still follow the sidebar window.",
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
            "Adjust on-hand or create a PO.",
            "Expect a Product Scorecard page — it does not exist.",
            "Treat Short $ as a Predict stockout. Shorts are a 4-week cover gap from the books.",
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
              title: "SKU cover",
              prompt: "How healthy is this product — sales versus last year, shorts, and GMROI?",
              why: "Product 360. Inventory Dash is the grade link.",
            },
            {
              title: "Stockout forecast",
              prompt: "Is this SKU forecast to stock out?",
              why: "Switch to Predict. That is a labeled forecast, not the Shorts table.",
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
            "Open Inventory Dash from the grade chip for warehouse and shorts export.",
            "Top customers on this SKU can jump you toward Customer 360.",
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
            "Choose a product to open the 360. — Pick a SKU.",
            "Stock looks stale. — Workspace → Data freshness.",
            "360 section missing. — Mike's 360 Data grant.",
          ],
        },
      ],
    },
  ],
};

export const PRODUCT_LINE_360_ARTICLE: HelpArticle = {
  slug: "product-line-360",
  title: "Product Line 360",
  summary:
    "One product line — top SKUs, margin, inventory, GMROI, shorts, and returns. There is no product-line scorecard. Pick a single line.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Product Line 360 is",
      blocks: [
        {
          type: "p",
          text: FAMILY_NOTE + " Open Mike's 360 Data → Product Line 360 (/mikes-360/product-line).",
        },
        {
          type: "p",
          text: "In-app blurb: one product line — invoices, top SKUs, margin, inventory value, GMROI, shorts, and returns. The grade chip links to Open Margin Report.",
        },
        {
          type: "callout",
          tone: "note",
          title: "No product-line scorecard",
          text: "The UI says there is no product-line scorecard. The letter is a mix grade versus last year, not a peer rank. A = Ahead on mix vs last year through F = Well behind.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Product Line 360",
      blocks: [
        {
          type: "ul",
          items: [
            "Invoice Variance expanded a Down row into product-line mix.",
            "You want top SKUs and low GMROI SKUs for one line.",
            "Stay on Margin Report for the ranked GP$ lists. Stay on Product 360 for one SKU.",
          ],
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to pick a line",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Product Line 360. Chooser label is Product line. URL keeps productLine=.",
            "Empty: Choose a product line to open the 360.",
            "If Filters has more than one product line selected: Sidebar has more than one product line. Pick a single line to open the 360.",
            "Follow-up chips: Line health · Top SKUs · Inventory.",
          ],
        },
      ],
    },
    {
      id: "what-it-shows",
      heading: "What you will see",
      blocks: [
        {
          type: "ul",
          items: [
            "Sales & GP — YTD, LYTD, YTD GP, Billed SKUs.",
            "Charts — YTD vs LYTD, Monthly billed.",
            "Inventory & cover — Stock value, GMROI, Short $, Returns.",
            "Tables — Top SKUs, Top customers, Margin signals, recent line invoices, Short / at-risk SKUs, Low GMROI SKUs.",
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
            "Open a 360 for two product lines at once.",
            "Expect a Product Line Scorecard — it does not exist.",
            "Rewind stock with Year / Month. Inventory is as-of the extract.",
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
              title: "Line health",
              prompt: "How healthy is this product line versus last year, and which SKUs are short or low GMROI?",
              why: "Product Line 360 — mix grade plus at-risk SKUs.",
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
            "Variance product-line downs link here. Pick one line if the sidebar has several.",
            "Drill a SKU to Product 360 when you need warehouse cover.",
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
            "Sidebar has more than one product line. — Clear Filters to one line, or pick in the chooser.",
            "Choose a product line to open the 360. — The chooser is empty.",
            "360 section missing. — Mike's 360 Data grant.",
          ],
        },
      ],
    },
  ],
};

export const MIKES_360_ARTICLES: HelpArticle[] = [
  CUSTOMER_360_ARTICLE,
  VENDOR_360_ARTICLE,
  SALESMAN_360_ARTICLE,
  PRODUCT_360_ARTICLE,
  PRODUCT_LINE_360_ARTICLE,
];
