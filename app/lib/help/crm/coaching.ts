import type { HelpArticle } from "../types";

export const CRM_COACHING_ARTICLE: HelpArticle = {
  slug: "coaching",
  title: "Coaching",
  summary:
    "Sales-manager workspace — conversion, pipeline coverage, stale deals, follow-up compliance, and the team leaderboard.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Coaching is",
      blocks: [
        {
          type: "p",
          text: "Coaching is the manager workspace at /crm/coaching. It reads the same book-scoped opportunities, activities, and Today follow-ups as the rest of Ask Mike CRM — then scores conversion, coverage, stale deals, follow-up compliance, and performance by salesperson.",
        },
        {
          type: "p",
          text: "It is not the Manager Dashboard and not Today. Manager Dashboard is the pipeline KPI desk. Today is the phone list. Coaching is how a manager sees whether the team is converting, covering the book, and following up on time.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Managers and masters only",
          text: "Salespeople stay on Today and the pipeline. The same book-mode badge as the rest of CRM applies — a manager with team codes sees that team, not the whole tenant.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open Coaching",
      blocks: [
        {
          type: "ul",
          items: [
            "You want win rate and Lead → Quote → Won conversion on this book.",
            "You want open pipeline $ by stage and owner, and there is no quota table to compare against.",
            "You need deals that went quiet — no call, email, or note — or a next-action date that already passed.",
            "You want overdue vs on-time follow-ups for the team, not just today’s phone list.",
            "You want a salesperson leaderboard: open $, won this month, win rate, stale, overdue.",
          ],
        },
        {
          type: "p",
          text: "Open the Manager Dashboard when you need to mark Won / Lost. Open Today when you need to work the calls. Stay in Ask Mike BI for invoice scorecards.",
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
            "From Home, use Coach the book or the Coaching tile — both show for managers and masters only.",
            "Or open /crm/coaching. Coaching is not a header tab. Header tabs stay Home, Accounts, Contacts, Pipeline, Manager Dashboard, Activity, Today, and Audit.",
            "Read conversion and coverage first, then the overdue follow-ups and stale list, then the leaderboard.",
            "Click a stale or overdue row to open the opportunity. Use Today for the phone list. Use Manager Dashboard for the pipeline desk.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Same book, no extra tables",
          text: "Coaching does not invent a quota or capacity table. Coverage is open $ by stage and owner. Follow-ups reuse Today’s overdue / today / upcoming buckets.",
        },
      ],
    },
    {
      id: "kpis",
      heading: "What the metrics mean",
      blocks: [
        {
          type: "ul",
          items: [
            "Quote / leads — opportunities that reached Quote or Won ÷ all opportunities on the book.",
            "Won / leads — closed won ÷ all opportunities. Same conversion as the Manager Dashboard.",
            "Won / Lost MTD — closed this calendar month.",
            "Pipeline coverage — open $ by Lead / Quote and by owner. No quota or capacity table exists, so this is the coverage view.",
            "Follow-up compliance — on-time (due today + upcoming) ÷ all follow-ups with a due date. Overdue is past the due day in America/New_York.",
            "Stale — open Lead / Quote with no logged call, email, or note in 14 days, or a next-action date before today.",
            "Win rate on the leaderboard — closed won ÷ closed won + lost for that salesperson. Ranked by won $ this month, then open pipeline. One person with more than one owner code (for example yb / CT / H) counts as one row.",
          ],
        },
      ],
    },
    {
      id: "what-mike-can",
      heading: "What Mike can do",
      blocks: [
        {
          type: "p",
          text: "Ask Mike on Coaching can quote the same conversion, coverage, stale, and follow-up numbers the page shows. He will not invent a quota or talk pay.",
        },
        {
          type: "ul",
          items: [
            "Ask “how is the team converting?” or “who is overdue on follow-ups?”",
            "Ask “which opportunities are stale?” — he should point at Coaching or the stale Pipeline filter.",
            "Predict stays for slip / expire / stall forecasts, not booked win rate.",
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
            "Stay with Mike — you need a conversion %, overdue count, or who is stale.",
            "Open Coaching — you need the leaderboard or the stale list in one place.",
            "Open Today — you need to make the calls.",
            "Open Pipeline — you need to mark Won / Lost or change stage.",
            "Ask a master user — Coaching is missing, or a salesperson can see the whole-team leaderboard.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Help does not change data",
          text: "These articles explain how to use Coaching. They do not grant manager access or add a quota table.",
        },
      ],
    },
  ],
};
