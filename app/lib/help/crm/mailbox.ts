import type { HelpArticle } from "../types";

export const CRM_MAILBOX_ARTICLE: HelpArticle = {
  slug: "mailbox",
  title: "Mailbox",
  summary: "Connect Google or Outlook so emails and meetings auto-capture onto accounts and opportunities.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Mailbox is",
      blocks: [
        {
          type: "p",
          text: "Mailbox connects your Google or Outlook inbox and calendar to Ask Mike CRM. When a thread or meeting includes a contact we already know, it is written as an Email or Meeting on that account. If the account has exactly one open opportunity, the item attaches there too.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Match is the email address",
          text: "We match the From / To / Cc / attendee address to Contacts. Unknown addresses are left unmatched — we do not invent an account.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Mailbox",
      blocks: [
        {
          type: "ul",
          items: [
            "You want sent and received mail to show on the account without typing a note.",
            "A calendar meeting should land on the open opportunity automatically.",
            "You need to paste addresses from a thread right now, before OAuth is set up.",
          ],
        },
      ],
    },
    {
      id: "how-to",
      heading: "How to connect and capture",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Mailbox in the CRM header.",
            "Connect Google or Connect Outlook. A master user must set the Google / Microsoft app keys first.",
            "Press Sync. Recent mail and meetings (about a week) are matched and written to Activity.",
            "Or use Capture a thread now: paste participant emails, pick Email or Meeting, save.",
          ],
        },
      ],
    },
    {
      id: "troubleshooting",
      heading: "If connect or sync fails",
      blocks: [
        {
          type: "ul",
          items: [
            "Connect says set CLIENT_ID. — A master adds GOOGLE_CRM_CLIENT_ID / SECRET or MICROSOFT_CRM_CLIENT_ID / SECRET, then you reconnect.",
            "Table missing. — A master applies the CRM owner pack (crm_mailbox_connection + GRANT to the app role). Do not change Inform tables.",
            "Sync captured 0. — The addresses are not on Contacts, or the items were already captured.",
          ],
        },
      ],
    },
    {
      id: "what-mike-can-quote",
      heading: "What Mike can quote",
      blocks: [
        {
          type: "ul",
          items: [
            "Which accounts got an auto-captured email or meeting today.",
            "Whether a mailbox is connected for this user.",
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
            "OAuth keys are set and Connect still fails after a reconnect.",
            "A known buyer email never matches the account.",
          ],
        },
      ],
    },
  ],
};
