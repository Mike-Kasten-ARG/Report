import type { HelpArticle } from "../types";

export const MORNING_BRIEF_ARTICLE: HelpArticle = {
  slug: "morning-brief",
  title: "Morning Brief",
  summary:
    "Start the day with the CEO decision cockpit — company health, position, sales, exceptions, and labeled forecasts. Custom Brief and Briefing settings live next to it.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Morning Brief is",
      blocks: [
        {
          type: "p",
          text: "Morning Brief is a page under Briefings in the left menu, next to Custom Brief. Open it from Home (the coffee-cup tile) or from Morning Brief under Briefings. The page title is Morning Brief. It is a morning decision cockpit from the same nightly books as the dashes — not a place to edit invoices or chase collections letters.",
        },
        {
          type: "ul",
          items: [
            "Morning Brief — /executive-overview — health, position, sales, Needs attention, and Forecasts — not facts.",
            "Custom Brief — /executive-overview/custom — up to five saved Ask Mike prompts you chose in Briefing settings.",
            "Briefing settings — /briefing — recipients, schedule, which scorecards ride the email, and Custom Brief on/off. That is a separate sidebar grant.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Two grants",
          text: "The Morning Brief and Custom Brief tabs share the Morning Brief permission. Briefing settings is its own grant. Ask why chips need the Ask Mike grant. Workspace Help is always available; the email schedule is not.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Morning Brief",
      blocks: [
        {
          type: "p",
          text: "Open it first thing — before you hunt Invoice, AR, Inventory, and Operations one by one. Stay on the Brief when you want a cross-module read. Leave it when you need a full table, export, or a 360.",
        },
        {
          type: "ul",
          items: [
            "You want one answer to “how healthy is the company this morning?”",
            "You want overdue AR, inventory value, fill rate, shorts, or expiring quotes called out in one list.",
            "A card already has Ask why — that chip is the right question.",
            "You want the same snapshot emailed after the send time, or a PDF to forward.",
          ],
        },
      ],
    },
    {
      id: "how-to-read",
      heading: "How to read the page",
      blocks: [
        {
          type: "ol",
          items: [
            "Check the freshness line under the subtabs. It shows the as-of date. AR, AP, and inventory are current positions. Sales follow the sidebar year / month / salesman / branch / product line / price group.",
            "Read Mike Says first. The health chip is Healthy, Mixed, or Strained. The sales chip is a letter plus score and opens the Sales Scorecard.",
            "Use What's driving it and Do this morning. Linked actions open the same dashes the Overview pages already drill into.",
            "Scan Needs attention. Severity chips are critical, high, or watch. Open → goes to the named dash. Ask why fills the drawer.",
            "Treat Forecasts — not facts as labeled predictions. Each row has a Prediction chip. Ask why there opens Predict mode.",
            "Use Position cards for Current AR, Current AP, Inventory value, and AR + Inv − AP. Use Sales cards for Yesterday through YTD / LYTD.",
          ],
        },
        {
          type: "p",
          text: "The page paints sales and position first, then fills LMTD, ops, shorts, and forecasts. That “Filling…” line is normal — not a broken load.",
        },
        {
          type: "callout",
          tone: "tip",
          title: "Download Brief PDF",
          text: "The header button downloads the executive snapshot plus the scorecards checked in Briefing settings. Custom Brief answers are not in the PDF today — open the Custom Brief tab or the email for those.",
        },
      ],
    },
    {
      id: "filters",
      heading: "How filters apply",
      blocks: [
        {
          type: "ul",
          items: [
            "Sales KPIs (Yesterday, This Week, Last Full Week, MTD, LMTD, YTD, LYTD) follow year, month, salesman, branch, product line, and price group.",
            "Position KPIs are current open AR, open AP, and on-hand inventory for this tenant. Year/month do not recut those three ledgers.",
            "No year/month selected means a live window anchored to today in America/New_York. Weeks are Sunday–Saturday. This week's % is versus last week to date (LWTD) — the same elapsed days last week — not the full prior week. Last Full Week is the prior complete Sunday–Saturday, shown as a separate reference.",
            "Customer, vendor, or product on the URL is for Ask why and 360 links — not the aggregate KPI queries.",
            "Switching tenants in Filters changes whose books you are reading. Confirm the tenant before you trust health.",
          ],
        },
      ],
    },
    {
      id: "custom-brief",
      heading: "Custom Brief",
      blocks: [
        {
          type: "p",
          text: "Custom Brief runs saved Ask Mike prompts and shows the answers on /executive-overview/custom. Setup is Ask Mike → save the prompt → Briefing settings → Enable Custom Brief → pick up to five → View Custom Brief.",
        },
        {
          type: "ul",
          items: [
            "Customize in Ask Mike opens saved prompts so you can add or edit wording.",
            "Refresh reruns the selected prompts with the current sidebar filters.",
            "Rerun in Ask Mike opens one prompt in the drawer. Schedule email uses the same 15-minute mail job as Morning Brief.",
            "A Predict badge means that saved prompt was stored in Predict mode — treat the answer as a forecast.",
            "Not enabled / No prompts selected send you to Briefing settings. Save a prompt first if the list is empty.",
          ],
        },
      ],
    },
    {
      id: "briefing-settings",
      heading: "Briefing settings and email",
      blocks: [
        {
          type: "p",
          text: "Open Briefing settings from the sidebar (gear). Recipients, schedule, and scorecards are stored for this tenant. The mail job only ticks; it does not choose who gets the mail.",
        },
        {
          type: "ul",
          items: [
            "Enabled — when on, the ticker sends once per matching local day after the send time.",
            "Recipients — add company emails. No recipients means nothing goes out.",
            "Schedule — days Sun–Sat, time, and timezone (America/New_York is the usual default).",
            "Scorecards to include — leave all unchecked to send only the executive snapshot. Sales, Customer, and Vendor are the usual set.",
            "Custom Brief — turn on and pick up to five saved prompts. Morning Brief email includes them when both are on.",
            "Save, then Send test brief now to prove the list. Last send shows the last timestamp or Never sent.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Email subject",
          text: "The scheduled mail looks like “Morning Brief · {as-of} · Sales {grade} · {n} exceptions”. Footer says it was scheduled from Briefing settings.",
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
            "Edit Mike Says, invent a health grade, or treat a Prediction as invoiced.",
            "Change the email list from the Morning Brief page — that is Briefing settings.",
            "Pick more than five Custom Brief prompts.",
            "Create per-prompt email schedules without Ask Mike access.",
            "Filter Current AR / AP / inventory by year/month.",
            "Chase letters, promises, or CRM records — those are Ask Mike Collections and Ask Mike CRM.",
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
              title: "Company health",
              prompt: "How healthy is the company this morning?",
              why: "Same framing question as Mike Says on Morning Brief.",
            },
            {
              title: "Why this health",
              prompt: "Why is the company mixed this morning on the Morning Brief?",
              why: "Matches the Why this health chip. Swap in Healthy or Strained if that is the chip you see.",
            },
            {
              title: "Overdue AR",
              prompt: "Why is overdue AR this high?",
              why: "Needs attention → Overdue AR opens AR Open with overdue in view.",
            },
            {
              title: "Forecasts",
              prompt: "Which SKUs are forecast to stock out, and what else is a prediction this morning?",
              why: "Switch to Predict. Every line is a forecast, not a booked stockout.",
            },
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
            "Click a Position or Sales card to open the dash behind the number. Ask why stays on the Brief.",
            "Sales grade opens the Sales Scorecard. Entity filters add a 360 chip when a customer, vendor, salesman, SKU, or line is already selected.",
            "Nothing flashing on the exception list means the exception rules are quiet — not that every dash is empty.",
            "If yesterday or MTD looks like $0 but YTD is not, check Workspace → Data freshness before calling it a crash.",
            "MoM n/a on the sales chip is the product suppressing a bad compare when the extract looks gappy.",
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
            "Morning Brief is missing from the rail. — Ask a master user for the Morning Brief grant, then sign out and back in.",
            "Ask why does nothing. — You need the Ask Mike grant. Help still opens; the drawer does not.",
            "Rule-based read while Ask Mike credentials are unavailable. — The Brief still shows numbers. Ask an admin about company Ask Mike setup.",
            "Custom Brief says Not enabled or No prompts selected. — Save a prompt in Ask Mike, then turn Custom Brief on in Briefing settings.",
            "Test brief was not sent. — Confirm recipients, Enabled, and that Briefing settings saved.",
            "API Error on the Brief. — Retry. If it repeats, open Invoice Overview and AR Open; those dashes may still load.",
          ],
        },
      ],
    },
  ],
};
