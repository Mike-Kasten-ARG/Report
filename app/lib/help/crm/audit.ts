import type { HelpArticle } from "../types";

export const CRM_AUDIT_ARTICLE: HelpArticle = {
  slug: "audit",
  title: "Audit",
  summary:
    "Who added what, and when — prospects, contacts, opportunities, quotes, won/lost, and activity notes. Not the Activity notepad.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Audit is",
      blocks: [
        {
          type: "p",
          text: "Audit is the create-and-close log for Ask Mike CRM. Each row is an event: who did it, when, what kind of event, and a one-line summary. Click through to the prospect, contact, opportunity, quote, or note.",
        },
        {
          type: "p",
          text: "This is not Activity. Activity is notes and last-touch you write on accounts and contacts. Audit is the ledger of creates and Won / Lost. Workspace → Audit Trail (under Settings) is a different log for the whole product — do not confuse it with this CRM tab.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Creates plus won and lost",
          text: "Filter chips: Opportunity added, Quote added, Contact added, Prospect added, Opportunity won, Opportunity lost, Activity note added — or All.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Audit",
      blocks: [
        {
          type: "ul",
          items: [
            "You want “what just changed” this morning — Home’s What changed action lands here.",
            "You need who created a prospect, contact, opportunity, or quote.",
            "You need who marked a deal Won or Lost, and when.",
            "You asked Mike “what was just created, won, or lost?” and want the same feed on a page.",
          ],
        },
        {
          type: "p",
          text: "Open Activity when you need the note text and last-touch, not the event stamp. Open the named record when you need to edit it — Audit does not edit.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to read the log",
      blocks: [
        {
          type: "ol",
          items: [
            "Click Audit in the CRM header, or What changed on Home.",
            "Use the filter chips to one event type, or All.",
            "Page with Previous / Next (50 rows at a time).",
            "Use the row’s link to open the entity.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "If you see a “until new activity is logged” note",
          text: "The page may show recent CRM records as a stand-in until new events write to the log. Treat those rows as a hint, then open the record. Fresh creates and closes should appear as real audit events.",
        },
      ],
    },
    {
      id: "vs-activity",
      heading: "Audit versus Activity",
      blocks: [
        {
          type: "ul",
          items: [
            "Audit — system log: added / won / lost (and that a note was added).",
            "Activity — the notepad: what you said, promised, or heard, plus last-touch on the account or contact.",
            "A new note can show up in both places: the text on Activity, the “note added” stamp on Audit.",
          ],
        },
        {
          type: "p",
          text: "Do not look for call notes in Audit summaries. Open Activity (or the Activity slot on the account / contact).",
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
            "Strong: “What was just created, won, or lost in the CRM audit?”",
            "Strong: “Who added prospects this week?”",
            "Weaker: “What’s going on?” — say audit or what changed.",
          ],
        },
        {
          type: "p",
          text: "Mike repeats recent events with actor and date. He does not hide a close, invent a create, or write a note. He will send you to Audit, Activity, or the pipeline — not to BI sales.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Audit cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Undo a create or a Won / Lost. Open the record and edit there.",
            "Show extract sync or Workspace data freshness. That is Settings → Data freshness.",
            "Show who changed an invoice or inventory row. That is not CRM.",
            "Replace the Workspace Audit Trail. Different log, different job.",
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
            "Stay on Audit — you need who / when / what kind of CRM event.",
            "Open Activity — you need the note itself.",
            "Open the record — you need to fix the deal, contact, or prospect.",
            "Ask a master user — Audit never loads, or creates you just made never appear after a refresh.",
            "Ask your admin — every CRM user sees an empty error on Audit.",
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
            "Start the day with All, then chip down to Won or Lost if you are reviewing closes.",
            "Ask Mike’s What changed starter is this feed.",
            "Actor is the signed-in user who saved the create or close.",
            "Empty Audit with a working pipeline usually means nothing has been created or closed yet on this tenant — or you are filtered too tight.",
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
            "Empty list. — Switch to All. Confirm tenant. Create something (prospect or opp) and refresh.",
            "I wrote a note and do not see the words. — Open Activity. Audit only stamps that a note was added.",
            "Wrong product Audit Trail. — You want CRM → Audit, not Workspace → Audit Trail.",
            "Link 404s. — The record may have been removed. Stay on Audit for the stamp; search the list pages.",
          ],
        },
      ],
    },
  ],
};
