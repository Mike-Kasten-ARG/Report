import type { HelpArticle } from "../types";

export const CRM_OPEN_OPPS_ARTICLE: HelpArticle = {
  slug: "open-opps",
  title: "Open Opps",
  summary:
    "Pipeline is the working board and deal list. Manager Dashboard is KPIs, aging, owner performance, and weighted forecast.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Open Opps is",
      blocks: [
        {
          type: "p",
          text: "Open opportunities are deals that are still in Lead or Quote. Won and Lost are closed. Pipeline is the working page — open list, search, create, and the kanban board. On a phone the open list is cards and the board stacks by stage so you can work a deal without a sideways scroll. Manager Dashboard is the scorecard — KPIs, rep performance, aging, opportunity conversion, quote → order conversion, and weighted forecast — not a second deal list. Both read the same book. Quote → order numbers live on Quotes and a Manager Dashboard glance; they are not Lead → Quote → Won.",
        },
        {
          type: "p",
          text: "Home’s Open opportunities, Pipeline $, and Weighted pipeline cards use Manager Dashboard. Pipeline in the CRM header opens the working page (open list, create form, and board). Manager Dashboard is the KPI / owner / aging page. Account YTD softness is sales $ vs last year (why this account is buying less) on each open row and pipeline card — the same variance as the account page, not a separate BI tab. A red Stale badge marks Lead/Quote deals with no logged call, email, or note in 14 days. Change Idle days on the list if your team uses a different window.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Open means Lead or Quote",
          text: "Weighted pipeline only includes open stages (default 20% Lead, 70% Quote) unless a row has its own probability. Won and Lost do not add to open $.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open the pipeline",
      blocks: [
        {
          type: "ul",
          items: [
            "You want open $, weighted pipeline, won/lost this month, or opportunity conversion (leads that reached Quote or Won).",
            "You need to mark a row Won or Lost in one click from the open list.",
            "You are creating a deal: name, account, stage, amount, close date, owner, probability, notes.",
            "You want aging — overdue close dates, 0–30 / 31–60 / 61–90 / 90+ days, or no date.",
            "You want deals that have gone quiet — Stale only on the open list (no call, email, or note in N days).",
            "You want “why is this account soft?” next to the deal — Account YTD on the row or card, full product/line tables on opportunity detail.",
            "You want Mike’s “what is on the open opportunities dash?” without clicking through cards.",
          ],
        },
        {
          type: "p",
          text: "Open Quotes when you need quote number, valid-until, or quote → order conversion (rate, days, expired, SO $). Open Audit when you need who created or closed a deal. Open Predict when you want slip risk, not booked open $.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to open and work it",
      blocks: [
        {
          type: "ol",
          items: [
            "From Home, use Work the pipeline, Manager Dashboard, or the Pipeline tile.",
            "From the header, click Pipeline for the board and list, or Manager Dashboard for KPIs and owner scorecards.",
            "Search by name or account. Owner chips (H, Ct, Sb, Unassigned) narrow the open list or scorecard to that Inform owner — they are not Master. Stage filters (when offered) narrow the board. Use Stale only to hide deals that still have a recent logged call, email, or note.",
            "Create an opportunity with the form on Pipeline: pick an account from the book, set amount and close date.",
            "On a row, click the name for detail (stage control, fields, account variance, quotes). Use one-click Won / Lost on the open list when you do not need the full page.",
            "Read Account YTD after the list paints — Soft / Up / Flat is invoice-line dollars vs last year, not the opportunity amount. Click the chip to open the account.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Detail is where quotes live",
          text: "Add or edit a quote on the opportunity page, not on the dash cards. The Quotes list is the tenant-wide book; the opportunity still owns the deal.",
        },
      ],
    },
    {
      id: "kpis",
      heading: "What the KPIs mean",
      blocks: [
        {
          type: "ul",
          items: [
            "Open $ / open count — Lead + Quote amounts.",
            "Weighted pipeline — amount × (row probability, or the stage default).",
            "Won MTD / Lost MTD — closed this calendar month.",
            "Conversion — how many leads reached Quote, and how many reached Won.",
            "Aging — buckets from close date (or created date when close is missing). Stale is different: last logged call / email / note on the opportunity, not the close date.",
            "By owner — who is carrying open dollars.",
            "Account softness — how many open-deal accounts are down / up / flat vs prior-year YTD sales $. The chip’s second line is the worst-down product line when they are soft.",
          ],
        },
        {
          type: "p",
          text: "These are booked CRM numbers, not forecasts. Predict will separately label deals that may slip past the close date.",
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
            "Strong: “What is on the open opportunities dash — open $, weighted pipeline, aging, and conversion?”",
            "Strong: “Which open opps are overdue?”",
            "Strong: “Which open opps are stale — no call, email, or note in 14 days?”",
            "Strong: “Show opportunities in Quote for Acme.”",
            "Weaker: “How’s sales?” — that is Ask Mike BI. Say pipeline or open opps here.",
          ],
        },
        {
          type: "p",
          text: "Mike will not mark Won / Lost for you, change amount, or treat a Predict slip line as invoiced. Next-step links go to the dash, the board, or Quotes.",
        },
      ],
    },
    {
      id: "what-it-cannot",
      heading: "What Open Opps cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Book an invoice or change GP%. That is Ask Mike BI.",
            "Collect past-due AR. Aging here is close-date aging on deals, not Collections buckets. Stale is last logged activity, not AR.",
            "Create a customer. Pick an account that already exists, or capture a prospect first on Accounts.",
            "Replace Quotes. A deal can have zero quotes; a quote always points back to an opportunity.",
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
            "Stay on the dash / board — you need open $, a stage move, one-click close, or a glance at account softness.",
            "Open the opportunity — you need notes, probability, lost reason, quotes, or the full YTD product/line variance next to this deal.",
            "Open the account — you need the same variance plus credit hold on the customer record.",
            "Ask Mike in Predict — you want slip risk with confidence and one action.",
            "Ask a master user — you cannot create a deal or the dash never loads.",
            "Ask your admin — every user sees a CRM connection error on Pipeline.",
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
            "Set a close date. Aging and slip forecasts both need it.",
            "Log a call, email, or note on the opportunity to clear Stale. Stage changes and next-action due dates do not count as last activity.",
            "Set probability on a row when 20% / 70% is wrong for that deal — weighted $ follows the row.",
            "Lost reason belongs on Lost deals. Fill it when you close lost.",
            "Ask Mike’s Open pipeline starter is this dash.",
            "Home weighted pipeline is the same number as the dash card.",
            "A red Soft chip is booked invoice mix, not a lost deal. Use it to pick the recovery conversation.",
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
            "Open $ looks low. — Won / Lost are excluded. Check stage and the month on won/lost MTD.",
            "Everything looks stale. — There may be no logged call / email / note yet; the clock then starts from the deal’s created date. Log activity on the opportunity, not only the account.",
            "Weighted $ does not match open $. — Weighting is 20/70 or the row probability, not 100%.",
            "Create fails. — Name is required. Pick an account from the list when you have one.",
            "I cannot find Dash. — Header → Manager Dashboard, or Home → Manager Dashboard.",
            "One-click Won / Lost did not refresh. — Reload the page. If it repeats, open the opportunity and set stage there.",
            "Account YTD says No invoice link. — The account is missing an Inform customer id. Softness cannot load until that link exists.",
            "Softness stays on “Account…”. — The list already painted; wait for the variance slice, or open the opportunity for the full block.",
          ],
        },
      ],
    },
  ],
};
