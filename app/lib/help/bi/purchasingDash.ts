import type { HelpArticle } from "../types";

export const PURCHASING_DASH_ARTICLE: HelpArticle = {
  slug: "purchasing-dash",
  title: "Purchasing Dash",
  summary:
    "Open POs, receipts, vendors, and late inbound. Sidebar year and month drive YTD/MTD ordered and received. Branch applies. Salesman is ignored.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Purchasing Dash is",
      blocks: [
        {
          type: "p",
          text: "Purchasing Dash is the PO and receipt book. Open it from Purchasing Dash. Landing page is Purchasing Overview. Year and month set ordered and received totals. Branch applies. Page filters: Vendor, Buyer, Warehouse.",
        },
        {
          type: "ul",
          items: [
            "Overview — Open POs, Open PO $, YTD/MTD ordered and received, % lines complete, Past promise, No promise date (aged 14+). Ordered vs received (last 12 months), top vendors by open $, Needs attention.",
            "Open POs — searchable/sortable PO list. Click a row for lines and receipts.",
            "Receipts — MTD/YTD receipt counts and dollars, distinct POs, Avg PO → first receipt. Search PO / product / receiving #.",
            "Vendors — vendor rollup; click through to Open POs for that vendor.",
            "Late inbound — Late open POs, Open $ still due. Table: PO, Vendor, Buyer, Whse, Due, Age, Qty open, Open $, Products, Status.",
            "What If — under What If → Purchasing: eight prompts for open PO value, aged POs, commitments, top-vendor prices, largest-supplier delay, no-promise POs, partial receipts, and monthly purchasing activity. Hypothetical numbers stay on What If — they do not rewrite live purchasing. Receive-all POs today stays on Inventory. Sales-order supplier delay stays on Open Orders.",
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
            "Morning Brief Needs attention pointed at Late inbound POs.",
            "You need open PO dollars, late inbound POs, or receipt pace.",
            "Ask Mike for the purchasing overview; open Late inbound or Open POs to work the list.",
            "Vendor 360 already assembled POs, receipts, and AP — use this dash for the full table and export.",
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
            "Set Year, Month, and Branch. Do not expect Salesman to change the PO book.",
            "Add Vendor, Buyer, or Warehouse on the page.",
            "Start on Overview. Nothing flashing on open POs or receipts means the exception list is quiet.",
            "Click a PO on Open POs or Late inbound for the line/receipt panel.",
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
            "Create, approve, or receive a PO in the ERP from this dash.",
            "Filter purchasing by salesman.",
            "Treat open PO $ as on-hand inventory. Inventory Dash is stock; this is inbound.",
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
              prompt: "How many open POs do we have, and how much is still open?",
              why: "Purchasing Overview KPIs.",
            },
            {
              title: "Late inbound",
              prompt: "Which POs are late inbound and how much open dollar is still due?",
              why: "Late inbound tab — same exception Morning Brief can raise.",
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
            "Overview still Loading vendors, monthly activity, and catalogs… — wait for slices; core KPIs may already be up.",
            "Late inbound empty. — Nothing is past due in this vendor/buyer/warehouse slice.",
            "Salesman filter “did nothing.” — Expected on this dash.",
            "Tab missing. — Purchasing Dash is a User Master grant.",
            "YTD receipts 0 or $0 received. — If Import Health shows 0 receipt rows, that is No receipt data loaded, not proof that receiving stopped.",
          ],
        },
      ],
    },
  ],
};
