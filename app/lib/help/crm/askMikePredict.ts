import type { HelpArticle } from "../types";

export const CRM_ASK_MIKE_PREDICT_ARTICLE: HelpArticle = {
  slug: "ask-mike-predict",
  title: "Ask Mike / Predict",
  summary:
    "In Ask Mike CRM, Ask quotes the live book. Predict returns labeled forecasts — slip, expire, stall — not booked facts.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Ask Mike is in CRM",
      blocks: [
        {
          type: "p",
          text: "Ask Mike in CRM is the same drawer you know from Ask Mike BI, scoped to this product. Open it from Ask your book / Predict on Home, the Ask Mike button in the CRM header, the Ask / Predict buttons on the Pipeline desk, the starter chips, or the Ask Mike tile on Home.",
        },
        {
          type: "p",
          text: "He only quotes numbers Ask Mike CRM already computes: accounts, contacts, prospects, opportunities, quotes, the open-opps dash, and audit. He is not a search box over the internet, and he does not change records.",
        },
        {
          type: "ul",
          items: [
            "Ask — booked facts: open $, weighted pipeline, quotes out, credit hold, open prospects, what just changed.",
            "Predict — labeled forecasts: pipeline slip, quote expiry, credit-hold stall, stalled prospects, contact gaps. Each line has confidence, drivers, and one action.",
            "Saved — keep a prompt, pin it, rerun it, or schedule email (same saved list pattern as BI).",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Your tenant, your pipeline",
          text: "Mike only sees the company you are signed into. Switching tenants changes whose book he reads. He never mixes companies.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to ask Mike first",
      blocks: [
        {
          type: "p",
          text: "Open Ask Mike before you click through Home, the dash, and Audit looking for one number. He is fastest when the question is already a CRM metric.",
        },
        {
          type: "ul",
          items: [
            "You want open $, weighted pipeline, aging, or conversion now.",
            "You want quotes that expire soon, or accounts on credit hold.",
            "You want open prospects that are not accounts yet.",
            "You want what was just created, won, or lost.",
            "You want a labeled forecast (slip / expire / stall) instead of a booked fact.",
          ],
        },
        {
          type: "p",
          text: "Open the screen itself when you need to edit a record, mark Won / Lost, add a quote, turn on Near me, or read Variance SKUs. Mike will still point you at those pages.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to open Ask and Predict",
      blocks: [
        {
          type: "ol",
          items: [
            "In Ask Mike CRM, click Ask Mike in the header — or Ask / Predict on the Pipeline desk under the tabs.",
            "On Home, use Ask your book or Predict in the lead strip — or the Ask Mike tile.",
            "Click a starter chip: Open pipeline, Quotes out, Credit hold, Open prospects, What changed.",
            "For forecasts, click Predict (or toggle Predict in the drawer). The drawer says forecasts are not facts.",
            "On a phone, use Voice if you see it. Allow the microphone, or type.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "If you do not see Ask Mike",
          text: "Your user needs the Ask Mike permission, and this tenant needs the CRM product. Workspace Help is available to every signed-in tenant user; the CRM drawer is not. Ask a master user, then sign out and back in. Open Ask Mike from a CRM page — the Workspace Help “Ask this” chips open the BI drawer.",
        },
      ],
    },
    {
      id: "how-to-ask",
      heading: "How to ask a good question",
      blocks: [
        {
          type: "p",
          text: "Say the CRM object and the window. Name the account when you have one. One question at a time works better than a paragraph of follow-ups.",
        },
        {
          type: "ul",
          items: [
            "Strong: “What is on the open opportunities dash — open $, weighted pipeline, aging, and conversion?”",
            "Strong: “Which accounts are on credit hold, and what are their account numbers?”",
            "Strong: “What quotes are open, and which are expiring soon?”",
            "Weaker: “How are we doing?” — pipeline, quotes, or audit?",
            "Weaker: “What’s our number?” — which CRM number?",
          ],
        },
        {
          type: "p",
          text: "If an account page is open, Mike prefers that account unless you name a different one. Press Enter to send. Shift+Enter starts a new line. Use a starter chip if you are new.",
        },
      ],
    },
    {
      id: "ask-vs-predict",
      heading: "Ask versus Predict",
      blocks: [
        {
          type: "p",
          text: "The CRM drawer has two modes. Collections does not have Predict. BI Predict is a different set (stockouts, churn-looking accounts) — do not use it for pipeline slip.",
        },
        {
          type: "ul",
          items: [
            "Ask — Mike queries the live CRM book and quotes booked numbers.",
            "Predict — rule-based CRM forecasts: pipeline slip / aging opps, quote expiry risk, credit-hold stall, stalled prospects, contact coverage gaps.",
            "Every Predict line is labeled a prediction. Confidence is High / Med / Low with drivers and one CRM action.",
            "Never treat a forecast as Won, expired, or invoiced. Open the linked opportunity, quote, account, or prospect.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Forecasts — not facts",
          text: "If Mike labels something a prediction, it did not happen yet. The disclaimer is on purpose. Open the dash behind the signal.",
        },
      ],
    },
    {
      id: "what-he-can",
      heading: "What Mike can do",
      blocks: [
        {
          type: "ul",
          items: [
            "Accounts — name, account number, status, credit hold.",
            "Contacts — name, email, phone, title, account.",
            "Prospects — open companies that are not accounts yet.",
            "Opportunities — stage, amount, close date, owner, stage totals.",
            "Quotes — number, amount, status, valid-until, opportunity.",
            "Open Opportunities Dash — open $, weighted pipeline, aging, conversion, won/lost MTD.",
            "Audit — who added what, and won / lost.",
            "Predict — the five CRM forecast types above, with a next-step link.",
            "Account prep talk-track — opener, YTD vs prior, open opps, last CRM note, one ask. Missing facts are skipped. On an account record, use the Prep this account chip.",
            "Meeting Brief — ~60 seconds: recent buy, variance, open opps, last touch. On an account record or a Today stop, use Prep this meeting. Missing facts are skipped.",
          ],
        },
      ],
    },
    {
      id: "what-he-cannot",
      heading: "What Mike cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Invent, estimate, or ballpark a number. If CRM does not compute it, he says so.",
            "Create, edit, or delete accounts, contacts, prospects, opps, or quotes.",
            "See another tenant, or combine two companies.",
            "Answer BI sales, inventory, GP%, or scorecards from inside CRM — he sends you to Ask Mike BI.",
            "Answer Collections aging, letters, or promise-to-pay from inside CRM — he sends you to Ask Mike Collections.",
            "Sort by Near me or read Variance SKU tables. Those stay on their screens.",
            "Print a quote or send a letter.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "When Mike says he does not have that",
          text: "Believe him. Open the CRM page he names, or switch products. Do not re-ask hoping for a guess.",
        },
      ],
    },
    {
      id: "when-to-escalate",
      heading: "When to escalate",
      blocks: [
        {
          type: "p",
          text: "Most questions should stay with Mike or the CRM page he names. Escalate only when the product cannot finish the job.",
        },
        {
          type: "ul",
          items: [
            "Stay with Mike — you need a KPI, a credit-hold list, or a labeled CRM forecast. Retry once if the drawer errors.",
            "Open the CRM screen — you need to edit, mark Won / Lost, add a quote, or scan a full table.",
            "Switch products — BI or Collections questions. Use the logo menu.",
            "Ask a master user — Ask Mike is missing, or CRM is not on this tenant.",
            "Ask your company admin — every question fails with a “no model” / credentials message.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "What not to escalate",
          text: "A polite “I don’t have that — open Opportunities” is Mike working correctly. Re-asking, or paging an admin for a how-to, will not create a new number.",
        },
      ],
    },
    {
      id: "examples",
      heading: "Questions that work",
      blocks: [
        {
          type: "p",
          text: "These match the CRM starter chips and Predict. Best asked from a CRM page (header Ask Mike or Pipeline desk). From this Help page, copy the question into CRM — Workspace “Ask this” opens Ask Mike BI.",
        },
        {
          type: "examples",
          items: [
            {
              title: "Open pipeline",
              prompt: "What is on the open opportunities dash — open $, weighted pipeline, aging, and conversion?",
              why: "Open Opportunities Dash — the same KPIs as Home.",
            },
            {
              title: "Quotes out",
              prompt: "What quotes are open, and which are expiring soon?",
              why: "Quotes book plus the near valid-until window.",
            },
            {
              title: "Credit hold",
              prompt: "Which accounts are on credit hold, and what are their account numbers?",
              why: "Accounts list — Hold vs OK.",
            },
            {
              title: "Open prospects",
              prompt: "What open prospects do we have that are not accounts yet?",
              why: "Create Prospect panel on Accounts.",
            },
            {
              title: "What changed",
              prompt: "What was just created, won, or lost in the CRM audit?",
              why: "Audit feed — creates plus closes.",
            },
            {
              title: "Pipeline slip forecast",
              prompt: "Which open opportunities are forecast to slip, and what else is a prediction this morning?",
              why: "Switch to Predict. Every line is a forecast, not a booked loss.",
            },
          ],
        },
      ],
    },
    {
      id: "saved-and-mail",
      heading: "Saved questions and schedules",
      blocks: [
        {
          type: "p",
          text: "If you ask it every Monday, save it. Saved prompts belong to you in this tenant. You can pin favorites, edit the wording, and rerun them without retyping — including Predict mode if you saved it that way.",
        },
        {
          type: "ul",
          items: [
            "Save — stores the text in the box (Ask or Predict). Give it a short name.",
            "Run — sends that saved prompt again.",
            "Schedule — emails the answer on a cadence (the same mail job as Morning Brief).",
            "Use Saved on the Pipeline desk to reopen the list without hunting the drawer.",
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
            "Read the source chips under the answer (“from Open Opportunities Dash”). They open the page that produced the number.",
            "Follow-ups work in the same chat. “Break that out by owner” is better than starting over.",
            "If an account is open, you can say “this account” — Mike already has it.",
            "Predict after you set close dates and valid-until dates. Empty dates starve the forecasts.",
            "Wrong product? BI questions in CRM get a polite redirect. Use the logo menu.",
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
            "“Ask Mike is not available for this user or tenant.” — Sign in, pick a tenant, confirm Ask Mike and the CRM product. Sign out and back in after a grant.",
            "The drawer never appears. — You are on an Ask Mike CRM page, not Workspace Help or BI. Use the header button.",
            "“Ask a question first.” — The box was empty. Type or use a chip.",
            "Credentials / “no model” errors. — Ask an admin. This is company setup, not your wording.",
            "Mike could not reach CRM. — Use Retry. If it repeats, open the matching CRM page; the page may still load.",
            "Predict looks empty. — No slip / expiry / stall signals right now, or a group skipped (he will say why). That is not booked pipeline disappearing.",
            "Voice does nothing. — Allow the microphone, or type.",
            "Saved list is empty. — You can still ask live questions. Saved needs the same Ask Mike access.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Still stuck?",
          text: "Open the matching article in this CRM Help tab, or open the CRM page Mike named. Help does not change permissions or data.",
        },
      ],
    },
  ],
};
