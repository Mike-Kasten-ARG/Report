import type { HelpArticle } from "../types";

export const CRM_PROSPECTS_ARTICLE: HelpArticle = {
  slug: "prospects",
  title: "Prospects",
  summary:
    "Companies that are not accounts yet. Create them on Accounts with + Create — there is no Prospects tab in the CRM header.",
  sections: [
    {
      id: "what-it-is",
      heading: "What a prospect is",
      blocks: [
        {
          type: "p",
          text: "A prospect is a company you are working that is not in the customer book yet. You capture company name (required), contact name, email, phone, and notes. Status starts open.",
        },
        {
          type: "p",
          text: "Prospects are not accounts, not contacts, and not opportunities. An account comes from the extract. A contact belongs to an account. An opportunity is a deal on the pipeline. Home’s “Open prospects” number counts these open companies — and the card still takes you to Accounts, because that is where they live.",
        },
        {
          type: "callout",
          tone: "note",
          title: "No Prospects header tab",
          text: "The CRM header stays Home, Accounts, Contacts, Opportunities, Activity, Today, Mailbox, Audit. Create Prospect is + Create on Accounts. A leftover /crm/prospects address redirects there.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to create a prospect",
      blocks: [
        {
          type: "ul",
          items: [
            "You met a company that cannot be found in Accounts search.",
            "You want Mike and Home to count them as an open prospect (and “new in the last 30 days”).",
            "You need a place for the first contact name and notes before they are in the book.",
          ],
        },
        {
          type: "p",
          text: "Do not create a prospect if the company already has an account number. Search Accounts first. Do not create a prospect if you meant to add a person to an existing account — that is + Contact.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to create and open one",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Accounts in Ask Mike CRM (Home → Prospects tile also lands here).",
            "Click + Create. The form is “Create Prospect.”",
            "Enter Company / account name (required). Add contact name, email, phone, and notes if you have them.",
            "Save. The new prospect opens in a drawer. The list above the account table updates.",
            "Click a prospect row later to reopen the drawer. Escape or Close dismisses it.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Company name is the key",
          text: "If save fails with “Company / account name is required,” that field was empty. Email, if you enter one, must look like an email.",
        },
      ],
    },
    {
      id: "on-the-record",
      heading: "What you see in the drawer",
      blocks: [
        {
          type: "ul",
          items: [
            "Company / account name, contact name, email, phone, notes.",
            "Status — open until they are converted in a later workflow.",
            "Created time and who captured them, when that is stored.",
            "If they have already been tied to an account, the drawer can link you to that account. Until then, they stay on this panel.",
          ],
        },
        {
          type: "p",
          text: "Creating a prospect writes an Audit event (“Prospect added”). That is the create log — not Activity notes.",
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
            "Strong: “What open prospects do we have that are not accounts yet?”",
            "Strong: “Find prospect Harbor Lighting.”",
            "Weaker: “New leads.” — say prospects if you mean this list, or opportunities if you mean the pipeline.",
          ],
        },
        {
          type: "p",
          text: "Mike counts open prospects and names the top rows. Predict may label a stalled prospect (no movement) as a forecast — not as “they are gone.” He cannot turn a prospect into an account or invent one that was never saved.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Prospects cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Insert a customer into the extract. They stay a prospect until conversion exists for this tenant.",
            "Create an opportunity by themselves. Open Opportunities and add a deal when you have an account (or the workflow your team uses).",
            "Replace Contacts. People on real accounts live under Contacts.",
            "Show up as their own header tab. If you cannot find them, you are not on Accounts.",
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
            "Stay on Accounts — you are capturing or reviewing a company that is not in the book.",
            "Search Accounts again — you may already have the customer.",
            "Open Opportunities — you are ready to put dollars and a stage on a deal.",
            "Ask a master user — + Create is missing or save always fails after a valid company name.",
            "Ask the extract owner — the company has been sold and should already be an account.",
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
            "Home KPI “Open prospects” and the Prospects tile both return you here.",
            "Ask Mike’s Open prospects starter is this same list.",
            "Use notes for why you captured them (show, referral, cold call) — Audit only stores that they were created.",
            "If Predict says a prospect may stall, open the drawer and call — do not treat the forecast as a closed loss.",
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
            "I cannot find Prospects in the header. — Open Accounts. That is by design.",
            "Save does nothing. — Company name is required. Read the red form error.",
            "Prospect list is empty. — Nobody has created one on this tenant yet, or load failed — check the error above the panel.",
            "I created a contact by mistake. — That person is on Contacts. The company is not a prospect unless you also + Create here.",
            "Home says 0 open prospects. — Same source as this panel. Create one, or you are on the wrong tenant.",
          ],
        },
      ],
    },
  ],
};
