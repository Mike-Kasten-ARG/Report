import type { HelpArticle } from "../types";

export const CRM_CONTACTS_ARTICLE: HelpArticle = {
  slug: "contacts",
  title: "Contacts",
  summary:
    "People on accounts — name, email, phone, job title, and email hygiene. Filter the list, open a drawer, or add a contact.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Contacts is",
      blocks: [
        {
          type: "p",
          text: "Contacts is the people list for this tenant’s customer accounts. Each row is a person: name (with the account beside it), email, phone, job title, and hygiene flags you can edit in the drawer. Vendor contacts are not on this list.",
        },
        {
          type: "p",
          text: "Contacts are not prospects. A prospect is a company that is not an account yet. A contact belongs to an account in the book. Notes you write about a person live on Activity, not in this table.",
        },
        {
          type: "callout",
          tone: "note",
          title: "One person, one account",
          text: "Open a contact and you will see the linked account. From an account, Contacts is already filtered to that company. Do not create a contact if you meant + Create Prospect on Accounts.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Contacts",
      blocks: [
        {
          type: "ul",
          items: [
            "You need a name, email, or phone before you call or send a quote.",
            "You are cleaning the list: contact type (AP, Buyer, Remit, Other), primary email, or “don’t send mass mail.”",
            "You want people near you today — Near me on this list uses the contact address, or the account ship-to if the person has none.",
            "You arrived from an account and only want that company’s people.",
          ],
        },
        {
          type: "p",
          text: "Ask Mike when you need “who is the buyer at Acme?” Open the list when you need to filter, page, or edit email, phone, job title, or hygiene.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to find and open a contact",
      blocks: [
        {
          type: "ol",
          items: [
            "In Ask Mike CRM, click Contacts in the header — or open Contacts from an account.",
            "Filter by name, email, or contact type (AP, Buyer, Remit, Other). Apply, then page through the list. This book is customers only.",
            "Click a name to open the drawer. Escape or Close dismisses it.",
            "Use + Contact to add a person. Pick the account, then name, email, phone, job title, and hygiene.",
            "Use Near me for closest first. Name sort returns the default order.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Coming from an account",
          text: "The account page’s Contacts button already scopes the list. Clear the account filter (or open Contacts from the header) when you need the whole book.",
        },
      ],
    },
    {
      id: "edit-details",
      heading: "Email, phone, and job title",
      blocks: [
        {
          type: "p",
          text: "In the drawer, Contact details lets you change this person’s email, phone, and job title. Save in the drawer. The change stays after you reload.",
        },
        {
          type: "ul",
          items: [
            "Type the new email, phone, or job title, then Save details.",
            "Leave a field unchanged to keep what is already there.",
            "A “Saved in CRM” hint means this app is showing the value you saved, not the warehouse extract.",
          ],
        },
        {
          type: "p",
          text: "Master, managers, and salespeople with CRM access can edit. Demo Mode still hides real names; your edits use the real contact and stay on that person.",
        },
      ],
    },
    {
      id: "hygiene",
      heading: "Email hygiene",
      blocks: [
        {
          type: "p",
          text: "In the drawer, Email hygiene lets you set how this person should be treated for mail and role.",
        },
        {
          type: "ul",
          items: [
            "Contact type — AP, Buyer, Remit, or Other. Leave unset if you do not know.",
            "Primary email — mark the inbox that should get the first message.",
            "Don’t send mass mail — keep this person off bulk email lists.",
          ],
        },
        {
          type: "p",
          text: "Save in the drawer. Hygiene does not send email and does not change Collections letters by itself — Collections can use these flags later.",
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
            "Strong: “Who are the contacts at Acme Supply?”",
            "Strong: “Find contacts with email on this account.”",
            "Weaker: “Give me everyone.” — say the account or a name.",
          ],
        },
        {
          type: "p",
          text: "Mike lists name, email, phone, title, and account. He does not invent a missing email, and he does not create or edit contacts. Predict may flag contact coverage gaps on open opportunities — that is a forecast, not a missing row in this table.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Contacts cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Create a company. That is + Create on Accounts (a prospect).",
            "Send a collection letter. That is Ask Mike Collections.",
            "Store call notes as the source of truth — write those on Activity (they also appear on the account / contact slots).",
            "Geocode a street pin. Near me uses ZIP or city+state, then miles from you.",
            "Show people from another tenant.",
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
            "Stay on Contacts — you need a phone, email, job title, or hygiene edit.",
            "Open the account — you need credit hold or YTD variance.",
            "Open Activity — you need last-touch notes, not the people table.",
            "Ask a master user — you cannot create a contact, or CRM Contacts never loads.",
            "Ask the extract owner — a person who is clearly in the ERP never appears after you confirmed tenant and filters.",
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
            "Filter contact type to Buyer before a quote call; AP or Remit before a Collections hand-off.",
            "The name column already shows the account — you do not have to open every drawer.",
            "Near me on Contacts prefers the person’s own address, then the account ship-to.",
            "If you opened Contacts from an account, the create sheet can keep that account selected.",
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
            "List looks too small. — You may still be filtered to one account or a name/email. Clear filters.",
            "Create fails. — Name and an account are required. Fix the form error and retry.",
            "Email, phone, or job title did not stick. — Save details in the drawer, then reload. If it fails again, ask a master user.",
            "Hygiene did not stick. — Save hygiene in the drawer, then reopen. If it fails again, ask a master user.",
            "Near me does nothing. — Allow location, or see the Near me article.",
            "Empty state. — Confirm the tenant. An empty filtered list is not the same as an empty book.",
          ],
        },
      ],
    },
  ],
};
