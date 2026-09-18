import type { HelpArticle } from "../types";

export const CRM_FIELD_PATH_ARTICLE: HelpArticle = {
  slug: "today",
  title: "Today",
  summary: "Today’s calls and follow-ups on the phone — log a note in seconds, then move the opportunity if the stage changed.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Today is",
      blocks: [
        {
          type: "p",
          text: "Today is the mobile follow-up list in Ask Mike CRM. It shows the calls and follow-ups due today, with a Log button that saves a call, email, or note in a few seconds. If the stop is an opportunity, you can change Lead / Quote / Won / Lost without opening the desktop editor.",
        },
        {
          type: "p",
          text: "It sits in the CRM header after Activity. Home also has a Today tile and a “Today’s follow-ups” chip. It is not a second CRM app and not a map.",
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
            "The buyer moved — you need to tap Quote, Won, or Lost on the phone.",
            "You want closest-first on today’s list, then work the top cards.",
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
            "Open a card. Tap Log call or Note, speak or type, then Save.",
            "If it is an opportunity, tap Stage and choose Lead, Quote, Won, or Lost. Add a next action if you have one.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Voice is the same mic as Ask Mike",
          text: "The microphone on the log sheet is the same voice-to-talk already on Ask Mike. Allow the mic once; then dictate the note and tap Save.",
        },
      ],
    },
    {
      id: "what-mike-can",
      heading: "What Mike can (and cannot) do on Today",
      blocks: [
        {
          type: "p",
          text: "Mike can still quote pipeline, a named account, or what just changed. He does not have your GPS and he will not mark a call complete in chat. Use Today for the tap, then ask Mike if you need the book behind the stop.",
        },
        {
          type: "ul",
          items: [
            "Use Today to log the call and move the stage.",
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
            "A turn-by-turn route. Near me is closest-first miles, same as Accounts.",
            "Create an opportunity or a quote. That stays on Opportunities.",
            "Collections promise-to-pay or aging. Switch to Ask Mike Collections.",
            "Edit every field on the opportunity. Stage and next action are the phone path; the rest is the opportunity page.",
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
            "Stay on Today — you need today’s list, a 10-second note, or a stage tap.",
            "Open the opportunity — you need amount, close date, lost reason detail, or a quote.",
            "Ask a master user — Today never appears in the CRM header.",
            "Use Accounts Near me — you are planning a route across the whole book, not today’s follow-ups.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "What not to escalate",
          text: "An empty list is valid when nothing is due today. Log a call from the button, or set a close date / next action on the opportunity.",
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
            "Tap Log as soon as the call ends — type or dictate one line, then Save.",
            "Filter to Calls when you are only working the phone block.",
            "Turn on Near me after the list loads if you are driving between stops.",
            "Use Stage on the card instead of opening the full opportunity when the only change is Lead → Quote or Won / Lost.",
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
            "The list is empty. — Nothing is due today yet. Log a call, or open Opportunities and set a close date.",
            "Save asks you to pick an account. — Search the book on the log sheet first.",
            "Voice does nothing. — Allow the microphone, or type the note. Same as Ask Mike voice-to-talk.",
            "Near me stays on name order. — Allow location, or keep the due-date order.",
            "Stage does not stick. — Open the opportunity page and try the stage control there.",
          ],
        },
      ],
    },
  ],
};
