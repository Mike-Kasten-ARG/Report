import type { HelpArticle } from "../types";

export const CRM_ACCOUNTS_ARTICLE: HelpArticle = {
  slug: "accounts",
  title: "Accounts",
  summary:
    "The customer book in Ask Mike CRM — search by name or account number, open a record, and see credit hold before you call.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Accounts is",
      blocks: [
        {
          type: "p",
          text: "Accounts is the customer book for this tenant. Each row is a company already in the extract: name, account number, status, last-touch date, phone, email, and whether they are on credit hold. Owner chips (H, Ct, Sb, Unassigned) narrow the list to that Inform book — Master is a role, not an owner. Click the name to open the account page.",
        },
        {
          type: "p",
          text: "This list is not prospects. Prospects are companies you captured that are not accounts yet — they live in the Create Prospect panel on the same page. This list is also not Invoice Dash customers or Collections aging. Those stay in Ask Mike BI and Ask Mike Collections.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Read the book, then act",
          text: "Accounts shows what the extract already knows. You do not add a sold customer here. Use + Create only when the company is not in the book yet (a prospect).",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Accounts",
      blocks: [
        {
          type: "ul",
          items: [
            "You need an account number, status, or credit-hold flag before you quote or ship.",
            "You want the people on that account — the account page links to Contacts filtered to this company.",
            "You want this account’s YTD vs last year (Variance) or a jump to Customer 360 in Ask Mike BI.",
            "You are about to visit or call nearby customers — use Near me on this list.",
            "You need to add a company that is not an account yet — + Create on this page.",
          ],
        },
        {
          type: "p",
          text: "Ask Mike first when you only need “who is on credit hold?” or a named account. Open the list when you need to scan, sort closest-first, or edit from the record.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to open and search",
      blocks: [
        {
          type: "ol",
          items: [
            "In Ask Mike CRM, click Accounts in the header — or the Accounts tile on Home.",
            "Type a name or account number in Search and submit. Clear search returns the full book.",
            "Click an account name to open the detail page.",
            "Use Near me if you want closest first (your browser will ask for location). Name sort puts the list back to A–Z.",
            "Use + Create only for a prospect that is not an account yet.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "If Accounts is empty",
          text: "Confirm you are on the right tenant. An empty book after a search usually means the name does not match — clear search and try the account number. If the whole tenant is empty, ask the person who owns the extract.",
        },
      ],
    },
    {
      id: "on-the-record",
      heading: "What you see on an account",
      blocks: [
        {
          type: "p",
          text: "The account page is the desk for one company. Fields include account number, status, phone, email, and credit hold (Hold or OK). On a phone, Call, Log, Reschedule, and Open stay on the bottom so you can work the visit without scrolling back up.",
        },
        {
          type: "ul",
          items: [
            "Call / Log / Reschedule / Open — the same field-sales taps as Today. Open goes to Contacts for this account.",
            "Contacts — opens Contacts already filtered to this account.",
            "Customer 360 — opens Mike's 360 in Ask Mike BI when the account is linked to an Inform customer. If that link is missing, the button is not offered.",
            "Variance — YTD vs prior-year YTD for this customer (invoice lines). Needs the same Inform customer link.",
            "Activity — notes and last-touch for this account. That is not the Audit log.",
            "Prep this meeting — one tap on this record. A 60-second Brief glues recent buy, variance, open opportunities, and last touch. Missing facts are skipped.",
            "Prep this account — one tap on this record’s Ask Mike chips. Mike reads variance, open opportunities, and last notes into a short talk track before a call.",
          ],
        },
      ],
    },
    {
      id: "what-mike-can",
      heading: "What Mike can quote",
      blocks: [
        {
          type: "p",
          text: "From any CRM page, ask Mike about accounts. He reads the same book you see here.",
        },
        {
          type: "ul",
          items: [
            "Strong: “Which accounts are on credit hold, and what are their account numbers?”",
            "Strong: “Find account Acme Supply.”",
            "Strong: “Prep this meeting” — only on an open account record (or a Today stop).",
            "Strong: “Prep this account” — only on an open account record.",
            "Weaker: “Tell me about customers.” — say the name, or ask for credit hold.",
          ],
        },
        {
          type: "p",
          text: "If you already have an account open, Mike prefers that account unless you name a different one. He will not change credit hold, edit the record, or invent an account that is not in the book.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Accounts cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Create a sold customer in the extract. + Create saves a prospect, not an account.",
            "Edit invoice history, inventory, or Collections letters. Those live in the other products.",
            "Show aging buckets, promise-to-pay, letterhead artwork, or Collections task lists. Open Ask Mike Collections for those desks.",
            "Show YTD variance without an Inform customer link on the account.",
            "Mix two tenants. Switch companies in the tenant picker first.",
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
            "Stay on Accounts — you need the book, credit hold, or the people on one company.",
            "Open Contacts / Opportunities / Quotes — you need people, a deal, or a quote on that account.",
            "Open Ask Mike Collections — you need aging, letters, or a broken promise.",
            "Open Customer 360 in Ask Mike BI — you need a health grade and a next step across dashes.",
            "Ask a master user — CRM is missing from the logo menu, or every account fails to load.",
            "Ask the extract owner — the company you sold last week is still not in the book after you confirmed the tenant.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "What not to escalate",
          text: "A missing Variance block because the Inform customer id is blank is the product telling you the link is not there. Re-asking Mike will not create it.",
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
            "Search by account number when two companies share a similar name.",
            "Last touch is the most recent call, email, or note on that account. A blank cell means no activity yet.",
            "Credit hold is on the list and the record — glance there before you promise a ship date.",
            "Near me uses ship-to ZIP (else bill-to). Rows with no usable address sink to the bottom.",
            "Home’s “Open prospects” card still lands on Accounts — that is where Create Prospect lives.",
            "Ask Mike’s Credit hold starter is the same list you can scan here.",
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
            "“Select a tenant” / empty book. — Pick a tenant in the header, then refresh.",
            "Search returns nothing. — Clear search. Try the account number. Spelling must match the book.",
            "Customer 360 or Variance is missing. — The account is not linked to an Inform customer yet.",
            "You need aging, letters, or a promise-to-pay. — Switch to Ask Mike Collections. CRM account detail does not show that desk.",
            "Near me stays on name sort. — Allow location, or the browser has no geolocation. See the Near me article.",
          ],
        },
      ],
    },
  ],
};
