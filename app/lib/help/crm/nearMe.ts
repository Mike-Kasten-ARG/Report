import type { HelpArticle } from "../types";

export const CRM_NEAR_ME_ARTICLE: HelpArticle = {
  slug: "near-me",
  title: "Near me",
  summary:
    "On Accounts and Contacts, sort closest first using your browser location and the address already on the record.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Near me is",
      blocks: [
        {
          type: "p",
          text: "Near me is a button on the Accounts list and the Contacts list. It asks the browser for your location, then re-sorts the list closest-first and shows distance in miles. It is not a map page and not a header tab.",
        },
        {
          type: "p",
          text: "Distance is a straight-line (as-the-crow-flies) mile figure to the record’s ZIP centroid — or to a city+state point when ZIP is missing. Many companies share a ZIP, so several rows can show the same miles.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Location stays in the browser",
          text: "Near me uses the location the browser already has for this page. If you deny permission, the list keeps name sort and does not switch to closest-first.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use Near me",
      blocks: [
        {
          type: "ul",
          items: [
            "You are in the field and want the closest account or contact first.",
            "You are planning a same-day route and only need a first cut (ZIP-level, not a turn-by-turn map).",
            "You already filtered Contacts to an area or an account and want the remaining customer contacts ordered by distance.",
          ],
        },
        {
          type: "p",
          text: "Skip Near me when you are hunting a known name or account number — use Search. Skip it when you need Collections aging or a 360 health read.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to turn it on",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Accounts or Contacts in Ask Mike CRM.",
            "Click Near me. Allow location if the browser asks.",
            "Wait for “Closest first.” A Distance column appears. The count line says closest first.",
            "Click Name sort to return to the default order and clear the location pin for this list.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Locating…",
          text: "The button disables while the browser is asking. If it sits there, check the browser’s location prompt (it may be behind the window). After a deny, the message says the current sort is kept.",
        },
      ],
    },
    {
      id: "addresses",
      heading: "Which address is used",
      blocks: [
        {
          type: "p",
          text: "The product does not drop a pin on the street line. It uses the address fields already on the record.",
        },
        {
          type: "ul",
          items: [
            "Accounts — ship-to city / state / ZIP first; if those are empty, bill-to.",
            "Contacts — the person’s own address first; if those are empty, the linked account’s ship-to, then bill-to.",
            "No usable city/state/ZIP — the row stays at the bottom in its old relative order, and distance shows as a dash.",
          ],
        },
      ],
    },
    {
      id: "what-mike-can",
      heading: "What Mike can (and cannot) do with Near me",
      blocks: [
        {
          type: "p",
          text: "Mike does not have your GPS. He can name accounts and contacts from the book, but he will not sort them by “near me” in chat. Use the button on the list, then work the top rows.",
        },
        {
          type: "ul",
          items: [
            "Use the list for closest-first.",
            "Ask Mike for credit hold, a named account, or contacts at a company once you know who is nearby.",
          ],
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Near me cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Drive-time or traffic. Miles are great-circle, not road miles.",
            "A live map or a printed turn-by-turn route. Open Route for today’s plus nearby stops.",
            "Sort Opportunities, Quotes, Audit, or Home.",
            "Override a denied browser permission. Name sort stays.",
            "Invent an address that is not on the account or contact.",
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
            "Stay on the list — you need a first-cut closest sort.",
            "Fix the address on the account / contact (or in the extract) if miles look wrong because ZIP is blank or shared.",
            "Ask a master user — Near me never appears on Accounts / Contacts.",
            "Use another maps tool — you need turn-by-turn after you pick the account.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "What not to escalate",
          text: "“Location denied — keeping the current sort” is Near me working correctly. Allow location in the browser, or keep searching by name.",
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
            "Search or filter first, then Near me — you only reorder the rows you already care about.",
            "On Accounts, read the small geo line under the name when Distance is on.",
            "Allow location once per browser; the page can reuse a recent reading for a few minutes.",
            "Two rows with the same miles likely share a ZIP. Open the record if you need the street.",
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
            "“Location is not available in this browser.” — Use a browser with geolocation, or stay on name sort.",
            "“Location denied.” — Site settings → allow location for this site, then click Near me again.",
            "“Could not read location.” — Retry once. Indoor GPS and timeouts keep name sort.",
            "Everyone is “—” miles. — Addresses are missing city/state/ZIP on those rows.",
            "Order looks odd vs the map app. — ZIP centroids and straight-line miles will not match drive time.",
          ],
        },
      ],
    },
  ],
};
