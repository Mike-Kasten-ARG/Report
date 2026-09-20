import type { HelpArticle } from "../types";

export const CRM_EMAIL_CALENDAR_ARTICLE: HelpArticle = {
  slug: "email-calendar",
  title: "Email + calendar",
  summary:
    "Connect Outlook or Google so mail threads and meetings land on Account and Opportunity activity.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Email + calendar is",
      blocks: [
        {
          type: "p",
          text: "Email + calendar capture pulls recent mailbox threads and calendar meetings into Ask Mike CRM. Matching uses a contact or account email. When one open opportunity is clear, the same item is also linked to that deal.",
        },
        {
          type: "p",
          text: "This is not Today’s follow-up list and not a second place to log a call. Manual notes stay on Activity. Captured items show a Captured mark on the account or opportunity timeline.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Nothing is captured until you connect",
          text: "If mailbox + calendar is not configured or not connected, the timeline says so. Connect Outlook or Google from Activity or Mailbox + calendar.",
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
            "You want last week’s email thread on the account without typing it in.",
            "A meeting just happened and you want it on the opportunity timeline.",
            "You are checking whether a mailbox is connected before a customer visit.",
          ],
        },
      ],
    },
    {
      id: "how-to-connect",
      heading: "How to connect",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Mailbox + calendar from Activity, or from the banner on an account or opportunity.",
            "Connect Outlook or Google and approve mail + calendar read.",
            "Sync now, or wait for the automatic pull. Matching items appear on the account (and opportunity when one is clear).",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "If the page says it is not configured",
          text: "A master user needs to set the Outlook or Google app credentials. Until then, keep logging email and meetings by hand on Activity.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What it cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Send mail or create calendar invites. This is capture only.",
            "Change Today’s salesperson cards or follow-up due list.",
            "Rewrite contact or account emails. Fix those on Contacts or the account.",
            "Match a thread with no known email. Log that one by hand.",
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
            "Stay on Activity — you only need to type a note.",
            "Open Mailbox + calendar — you need to connect or sync.",
            "Ask a master user — the page says mailbox + calendar is not configured.",
            "Ask your admin — connect works but nothing ever matches a known contact email.",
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
            "Keep contact emails current. Capture matches the address on the message or invite.",
            "Disconnect when you leave a tenant or stop using that mailbox.",
            "Captured meetings do not create Today follow-ups. Add a follow-up date yourself if you need it back on Today.",
          ],
        },
      ],
    },
  ],
};
