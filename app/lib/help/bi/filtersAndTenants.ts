import type { HelpArticle } from "../types";

export const FILTERS_AND_TENANTS_ARTICLE: HelpArticle = {
  slug: "filters-tenants",
  title: "Filters and tenants",
  summary:
    "The left Filters panel sets the book Mike and the dashes read. Tenant switch changes company. Inventory and some warehouse numbers ignore year/month — they are as-of the extract.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Filters and tenants are",
      blocks: [
        {
          type: "p",
          text: "The Filters panel in the left sidebar is the same window for Invoice, Morning Brief, scorecards, 360s, and Ask Mike. A compact chip summary of year, branch, salesperson, and tenant/company stays readable even when the panel is collapsed. Header reads Filters or Filters (N active). Clear filters resets the URL filters. Jump to… searches sidebar groups, sections, and subtabs. Home at the top of the rail returns to the command center. The rail is grouped as Briefings, Overview, Mike's 360, Sales, What If, Finance, Inventory & Operations, Build, Settings, and Administration — BI / CRM / Collections stay in the logo product switcher.",
        },
        {
          type: "ul",
          items: [
            "Year — Last 3 years, or one calendar year.",
            "Month — All Months, or January–December.",
            "Salesman — multi-select of Inform codes. Labels show name plus code. Tenant Admin sees every rep (All). Salesman users see All mine or any subset of their assigned codes. A salesman with one assigned code sees that assignment read-only.",
            "Tenant — the signed-in company (shown when you have more than one).",
            "Branch — All Branches, or one branch.",
            "Product Line — All product lines, multi-select, searchable.",
            "Price Group — All price groups, multi-select, searchable.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Your tenant, your numbers",
          text: "Mike and every dash only see the company you are signed into. Switching Tenant in Filters (or the tenant picker) changes whose books you read. He never mixes companies. Switching tenants clears salesman, branch, product line, and price group.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to change Filters",
      blocks: [
        {
          type: "ul",
          items: [
            "Before you ask Mike, download a Brief PDF, or export Raw Data — he and the export use this window unless you override it in the question.",
            "When a 360 or scorecard rank looks like the whole company and you meant one branch.",
            "When you jumped from Home and the previous page’s year is still on the URL.",
          ],
        },
      ],
    },
    {
      id: "what-applies",
      heading: "What each dash does with Filters",
      blocks: [
        {
          type: "ul",
          items: [
            "Invoice, Returns, Open Order, Operations, Morning Brief sales cards — year, month, salesman, branch, product line, price group apply.",
            "AR Open / Paid — year, month, salesman, branch. AP Open / Payments — year, month, branch (salesman ignored).",
            "Purchasing — year/month drive YTD/MTD ordered and received. Branch applies. Salesman is ignored.",
            "GL — year and month (plus on-page Report / GROUP). P&L / Balance Sheet also follow Branch: All branches is the consolidated company statement; one branch recuts the same layout when the ledger is posted by branch. Not a salesman book.",
            "Inventory Overview, Value, GMROI, Shorts — year/month ignored. Stock is a current snapshot, not a dated ledger. Product line and price group can still slice the page.",
            "AR MoM, AP MoM, Inventory MoM — frozen snapshots with their own Month control. Prior months never recalculate.",
            "Scorecards and 360s — follow the invoice-style sidebar window. Product Line 360 needs a single line.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Customer, vendor, product on the URL",
          text: "Those are usually chooser or drill params. Morning Brief aggregate KPIs do not recut by customer. Ask why and 360 links do use them.",
        },
      ],
    },
    {
      id: "home-and-access",
      heading: "Home, logo menu, and missing tabs",
      blocks: [
        {
          type: "p",
          text: "Home is the command center: Welcome back, {you}. Only workspaces you can access are shown. The Ask Mike card appears if you have that grant. Tiles match the left sidebar order.",
        },
        {
          type: "ul",
          items: [
            "This account does not have access to any main tabs… — ask a master user to grant tabs in User Master, then sign out and back in.",
            "The logo menu switches Ask Mike BI, Ask Mike CRM, and Ask Mike Collections when those products are on the tenant.",
            "Ask Mike in the rail shows AI when the rail is collapsed. No button means no Ask Mike grant.",
            "Workspace is always listed. Master Settings appears only for master users.",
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
            "Pick a custom date range (for example the 3rd through the 17th). Use Year + Month.",
            "Rewind inventory or warehouse on-hand with Year / Month.",
            "Keep salesman/branch lists after a tenant switch — those lists reload for the new company.",
            "Grant yourself a tab. That is User Master.",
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
              title: "Same window as Filters",
              prompt: "What is YTD GP% on invoices for the current sidebar window?",
              why: "Mike reads year, month, salesman, branch, product line, and price group already set.",
            },
            {
              title: "Inventory as-of",
              prompt: "What is inventory value and which SKUs are short?",
              why: "Inventory is as-of the extract. Year/month in Filters do not apply.",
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
            "Wrong company. — Check Tenant in Filters. Mike never mixes tenants.",
            "Filters (N active) after you thought you cleared. — Click Clear filters. Some pages also have local filters (Customer, Vendor, Warehouse) that Clear filters does not wipe.",
            "Salesman list empty after tenant switch. — Wait for / refresh. Lists load for the new tenant.",
            "Numbers look like last year. — Confirm Year is not a closed year, and Month is not still set from a drill.",
            "Inventory did not change when you picked a month. — Expected. Open Data freshness if the as-of date is old.",
          ],
        },
      ],
    },
  ],
};
