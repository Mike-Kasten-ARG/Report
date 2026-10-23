import type { HelpArticle } from "../types";

export const CRM_FIELD_PATH_ARTICLE: HelpArticle = {
  slug: "today",
  title: "Today",
  summary: "Today’s calls and follow-ups on the phone — work the list, then open Activity or the opportunity.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Today is",
      blocks: [
        {
          type: "p",
          text: "Today is the mobile follow-up list in Ask Mike CRM. It shows the calls and follow-ups due today. Each card leads with the customer, contact, phone, reason for follow-up, related opportunity, and due time. Call, Log, Reschedule, and Open sit in a two-column tap grid on the phone so they do not spill sideways. The same four actions stick to the bottom of Account and Opportunity detail. Voice captures a quick note. Outcome logs what happened at the stop and can schedule the next follow-up. Complete finishes the item with no further follow-up. Prep still opens a 60-second Brief, and Stage is there when the stop is an opportunity.",
        },
        {
          type: "p",
          text: "It sits in the CRM header after Activity. Home also has a Today tile and a “Today’s follow-ups” chip. Route (/crm/route) is the same book with nearby stops mixed in — use it when you are driving the day. It is not a second CRM app and not a map.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Same book, smaller taps",
          text: "Notes still land on the account (and on the opportunity when that feed is live). Near me on this list reuses the same location permission as Accounts and Contacts.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use Today",
      blocks: [
        {
          type: "ul",
          items: [
            "You are in the car or on a jobsite and need today’s stops, not the full Activity table.",
            "You just hung up and want the note saved before the next driveway.",
            "The buyer moved — you need to change Quote, Won, or Lost on the phone.",
            "You want closest-first on today’s list, then work the top cards.",
            "You are a manager or master checking who on the team has not logged a CRM activity this week — the Manager exceptions panel sits above today’s stops.",
          ],
        },
        {
          type: "p",
          text: "Stay on Accounts or Contacts when you are hunting a name. Stay on Opportunities when you are editing amount, close date, or quotes. Stay on Activity when you want the full note history.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to work the day",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Today from the CRM header, or tap Today’s follow-ups on Home.",
            "Optional: tap Near me so the closest account is first.",
            "Open a card. Tap Call if you have a number, Log the note, Voice for a spoken note, Outcome to log the stop and the next follow-up, Complete when nothing else is due, Reschedule if the buyer moved, or Open the record.",
            "If it is an opportunity, tap Stage to open the opportunity and choose Lead, Quote, Won, or Lost.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Activity is the log",
          text: "Today’s Activity button opens the same Activity page already in the CRM header. Save the call, email, or note there. Stage opens the opportunity page.",
        },
      ],
    },
    {
      id: "what-mike-can",
      heading: "What Mike can (and cannot) do on Today",
      blocks: [
        {
          type: "p",
          text: "Mike can still quote pipeline, a named account, or what just changed. He does not have your GPS and he will not mark a call complete in chat. Use Today for the list, then ask Mike if you need the book behind the stop.",
        },
        {
          type: "ul",
          items: [
            "Use Today to see the stops, Prep for a 60-second Brief, then Activity to log the call and the opportunity to move the stage.",
            "Ask Mike for credit hold, open quotes, or why an account looks quiet once you know who you are standing in front of.",
          ],
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Today cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "A turn-by-turn map. Route and Near me are closest-first miles, same as Accounts.",
            "Create an opportunity or a quote. That stays on Opportunities.",
            "Collections promise-to-pay or aging. Switch to Ask Mike Collections.",
            "Edit every field on the opportunity. Stage opens the opportunity page; the rest stays there.",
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
            "Stay on Today — you need today’s list of calls and follow-ups.",
            "Open the opportunity — you need amount, close date, lost reason detail, or a quote.",
            "Ask a master user — Today never appears in the CRM header.",
            "Open Route — you want today’s stops plus nearby accounts from the book.",
            "Use Accounts Near me — you are planning a route across the whole book, not today’s follow-ups.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "What not to escalate",
          text: "An empty list is valid when nothing is due today. Log a call from Activity, or set a close date / next action on the opportunity.",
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
            "Tap Activity as soon as the call ends — one line on the account is enough.",
            "Filter to Calls when you are only working the phone block.",
            "Turn on Near me after the list loads if you are driving between stops.",
            "Use Stage on the card to jump to the opportunity when the only change is Lead → Quote or Won / Lost.",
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
            "The list is empty. — Nothing is due today yet. Log a call on Activity, or open Opportunities and set a close date.",
            "Activity asks you to pick an account. — Search the book on Activity first, or open the card that already has the account.",
            "Near me stays on name order. — Allow location, or keep the due-date order.",
            "Stage does not stick. — Save the stage on the opportunity page.",
          ],
        },
      ],
    },
  ],
};
