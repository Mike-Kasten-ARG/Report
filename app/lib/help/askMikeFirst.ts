import type { HelpArticle } from "./types";

/** Featured Help Desk article. Lives under Workspace → Help → Ask Mike BI. */
export const ASK_MIKE_FIRST_ARTICLE: HelpArticle = {
  slug: "ask-mike-first",
  title: "Ask Mike First",
  summary:
    "Start with Mike before you hunt through dashes. He reads the same live numbers you already see in Ask Mike BI — and only those numbers.",
  featured: true,
  sections: [
    {
      id: "what-it-is",
      heading: "What Ask Mike is",
      blocks: [
        {
          type: "p",
          text: "Ask Mike is the chat button on the left sidebar (it says “AI” when the rail is collapsed). On Home it is also the large card at the top. Click it and a drawer opens from the right. You type a question in plain English. Mike answers from the signed-in tenant’s dashboards.",
        },
        {
          type: "p",
          text: "Mike is not a search box over the whole internet, and he is not a place to change data. He is the analyst who already sits on your Invoice, Inventory, AR/AP, and 360 screens — in one conversation.",
        },
        {
          type: "ul",
          items: [
            "Ask Mike BI — the sidebar drawer on every BI page, including Home and Workspace.",
            "Ask Mike CRM — the same drawer inside Ask Mike CRM (Accounts, Contacts, Pipeline, Manager Dashboard, Activity, Audit).",
            "Ask Mike Collections — the same drawer plus a light desk strip on Collections pages.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Your tenant, your numbers",
          text: "Mike only sees the company you are signed into. Switching tenants in the sidebar (or the tenant picker) changes whose books he reads. He never mixes companies.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to ask Mike first",
      blocks: [
        {
          type: "p",
          text: "Open Ask Mike before you click through four dashes looking for one number. He is fastest when the question is already a metric the product computes.",
        },
        {
          type: "ul",
          items: [
            "You want a number now: YTD GP%, overdue AR versus AP, fill rate, open PO dollars, inventory value.",
            "The question spans more than one module (“how healthy are we this morning?” or “what should I do about this customer?”).",
            "A Morning Brief card has an “Ask Mike why” chip — that chip is already the right question.",
            "A MoM KPI is red: tap “Why is this down?” on Morning Brief, Invoice Variance, or a scorecard. Mike lists the customers, product lines, and invoices causing the move.",
            "You want a labeled forecast (stockouts, churn-looking accounts, pipeline slip) instead of a booked fact.",
            "You ask the same question every week and want to save it, pin it, or email it on a schedule.",
          ],
        },
        {
          type: "p",
          text: "Open the dash itself when you need to scan a full table, sort, export, print a letter, edit a CRM record, or build a report. Mike will still point you at those screens.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to open Ask Mike",
      blocks: [
        {
          type: "ol",
          items: [
            "In Ask Mike BI, click Ask Mike in the left sidebar — or the Ask Mike card on Home.",
            "On Morning Brief and some scorecards, use “Ask Mike why”, “Why is this down?”, or “Ask Mike a follow-up”. The question is filled in for you.",
            "On a Mike's Builder dashboard, use an Ask Mike card or “Summarize with Ask Mike”.",
            "In Ask Mike CRM, use the Ask Mike button in the CRM header (or the desk starters under it).",
            "In Ask Mike Collections, use Ask Mike in the rail or the desk strip on Aging / Task List.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "If you do not see Ask Mike",
          text: "Your user needs the Ask Mike permission in User Master. Workspace Help is available to every signed-in tenant user; the chat drawer is not. Ask a master user to grant Ask Mike, then sign out and back in.",
        },
      ],
    },
    {
      id: "how-to-ask",
      heading: "How to ask a good question",
      blocks: [
        {
          type: "p",
          text: "Say the metric and the window. Name the customer, vendor, SKU, product line, or salesman when you have one. One question at a time works better than a paragraph of follow-ups.",
        },
        {
          type: "ul",
          items: [
            "Strong: “What is YTD GP% on invoices?”",
            "Strong: “How much AR is overdue versus AP overdue?”",
            "Strong: “How healthy is Acme Supply and what should I do next?”",
            "Weaker: “Tell me everything about sales.” Mike will guess which dash you meant.",
            "Weaker: “What’s our number?” — which number, and for which window?",
          ],
        },
        {
          type: "p",
          text: "The sidebar filters already apply: year, month, salesman, branch, product line, and price group. If a customer, vendor, or product is selected on the page, Mike prefers that entity. You can still name a different one in the question.",
        },
        {
          type: "ul",
          items: [
            "Press Enter to send. Shift+Enter starts a new line.",
            "Use a starter chip if you are new — those are the same grounded questions Mike is built to answer.",
            "On a phone, tap Voice to dictate. Allow the microphone when the browser asks. If Voice is unavailable, type instead.",
            "Saved lets you keep a prompt, pin it, rerun it, or schedule an email. Save stores the text in the box; Ask Mike sends it.",
          ],
        },
      ],
    },
    {
      id: "ask-vs-predict",
      heading: "Ask versus Predict",
      blocks: [
        {
          type: "p",
          text: "The drawer has two modes in Ask Mike BI (and in Ask Mike CRM): Ask and Predict. Collections stays on Ask only.",
        },
        {
          type: "ul",
          items: [
            "Ask — Mike queries the live dashes and quotes booked numbers (MTD, YTD, as-of inventory, open AR, pipeline).",
            "Predict — Mike returns labeled forecasts: confidence, drivers, and one action. These are not booked facts. The drawer says “Forecasts — not facts.”",
            "In CRM Predict, ask about opps that may slip, quotes that may expire, or prospects that may stall.",
            "In BI Predict, ask about SKUs forecast to stock out or accounts that look like churn.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Never treat a forecast as invoiced",
          text: "If Mike labels something a prediction, it did not happen yet. Open the linked dash to see the books behind the signal.",
        },
      ],
    },
    {
      id: "what-he-can",
      heading: "What Mike can do",
      blocks: [
        {
          type: "p",
          text: "In Ask Mike BI he can read the same modules you see in the left sidebar — when you have those tabs.",
        },
        {
          type: "ul",
          items: [
            "Morning Brief — company health to start the day.",
            "Invoice Dash — merchandise dollars, invoice count, GP%, mix, variance.",
            "Returns Dash — return dollars by customer, product, and line.",
            "GL Dash — product sales YTD, cash flow, budgets, financial ratios.",
            "AR/AP Dash — open and paid invoices, overdue AR versus AP, month-over-month.",
            "Open Order Dash — open orders, expiring quotes, customer backlog.",
            "Inventory Dash — on-hand value, shorts, GMROI and turns.",
            "Operations Dash — fill rate, backorders, writers, cycle times, warehouse.",
            "Purchasing Dash — open POs, receipts, vendors, late inbound.",
            "Executive Scorecards — customer, vendor, sales, and salesperson grades.",
            "Mike's 360 — customer, vendor, salesman, product, and product line health plus a next step.",
          ],
        },
        {
          type: "p",
          text: "In Ask Mike CRM he stays on CRM: accounts, contacts, prospects, the open-opportunities pipeline, quotes, activity, and what just changed in audit. In Ask Mike Collections he stays on collections: aging, who broke promise-to-pay, what to chase today, letter status, and calendar follow-ups.",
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
            "Invent, estimate, or “ballpark” a number. If a dash does not compute it, he says so.",
            "Change invoices, inventory, CRM records, collection letters, or Workspace settings.",
            "See another tenant, or combine two companies.",
            "Answer payroll, HR, return reasons, or columns the dashes do not have.",
            "Quote a dash you are not allowed to open. He only reads tabs you can access.",
            "Talk about BI sales or inventory from inside CRM, or about collections aging from inside CRM — he will send you to the right product.",
            "Talk about CRM pipeline from inside Collections, or the other way around.",
            "Print a letter, blast email, or build a report layout. Those stay on their own screens.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "When Mike says he does not have that",
          text: "Believe him. Open the dash he names, or switch to the matching product tab in this Help page. Do not re-ask the same question hoping for a guess.",
        },
      ],
    },
    {
      id: "when-to-escalate",
      heading: "When to escalate",
      blocks: [
        {
          type: "p",
          text: "Most questions should stay with Mike or the dash he names. Escalate only when the product cannot finish the job — not because the first answer was “I don’t have that.”",
        },
        {
          type: "ul",
          items: [
            "Stay with Mike — you need a KPI, a 360 health read, or a labeled forecast. Retry once if the drawer errors.",
            "Open the dash or the other product — you need a full table, export, letter, CRM edit, or a report layout. Use the logo menu for Ask Mike CRM or Ask Mike Collections.",
            "Ask a master user — you cannot see Ask Mike, or a tab you need is missing. That is a User Master grant, not a Mike problem.",
            "Ask your company admin — every question fails with a “no model” / credentials message, or every user on the tenant is blocked the same way.",
            "Ask the person who owns the extract — numbers look a day behind after you confirmed the tenant and checked Workspace → Data freshness.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "What not to escalate",
          text: "A polite “I don’t have that — open Purchasing overview” is Mike working correctly. Re-asking, or paging an admin for a how-to, will not create a new number.",
        },
      ],
    },
    {
      id: "examples",
      heading: "Questions that work",
      blocks: [
        {
          type: "p",
          text: "These match the starter chips in the Ask Mike BI drawer. Click Ask this to open the drawer with the question filled in (you still need Ask Mike access).",
        },
        {
          type: "examples",
          items: [
            {
              title: "Company health",
              prompt: "How healthy is the company this morning?",
              why: "Morning Brief — one cross-module read to start the day.",
            },
            {
              title: "Invoice GP%",
              prompt: "What is YTD GP% on invoices?",
              why: "Invoice Dash KPIs for the current sidebar window.",
            },
            {
              title: "AR versus AP",
              prompt: "How much AR is overdue versus AP overdue?",
              why: "AR/AP Dash — cash tied up versus cash you owe.",
            },
            {
              title: "Inventory shorts",
              prompt: "What is inventory value and which SKUs are short?",
              why: "Inventory Dash value plus shorts, as-of the extract.",
            },
            {
              title: "Customer 360",
              prompt: "How healthy is this customer and what should I do next?",
              why: "Uses the customer already selected on the page, or the name you type.",
            },
            {
              title: "Stockout forecast",
              prompt: "Which SKUs are forecast to stock out, and what else is a prediction this morning?",
              why: "Switch to Predict. Every line is a forecast, not a booked stockout.",
            },
          ],
        },
        {
          type: "p",
          text: "In CRM, try “What is on the open opportunities dash?” or “Which accounts are on credit hold?” In Collections, try “Who is past due?” or “Who broke promise-to-pay?”",
        },
      ],
    },
    {
      id: "saved-and-mail",
      heading: "Saved questions, schedules, and Custom Brief",
      blocks: [
        {
          type: "p",
          text: "If you ask it every Monday, save it. Saved prompts belong to you in this tenant. You can pin favorites, edit the wording, and rerun them without retyping.",
        },
        {
          type: "ul",
          items: [
            "Save — stores the text in the box (Ask or Predict). Give it a short name.",
            "Run — sends that saved prompt again, including Predict mode if you saved it that way.",
            "Schedule — emails the answer on a cadence (the same 15-minute mail job as Morning Brief).",
            "Custom Brief — Briefing settings can include saved Ask Mike prompts on the morning email. You need Ask Mike access to attach or edit those prompts.",
            "Dashboard cards — Mike's Builder can pin an Ask Mike card that launches a saved prompt from a live dashboard.",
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
            "Check the sidebar year / month / branch before you ask. Mike answers in that window unless you override it in the question.",
            "Read the source chips under the answer (“from Purchasing overview”). They open the dash that produced the number.",
            "Next-step links are the same screens the Overview pages already drill into — use them instead of asking “where do I click?”",
            "Follow-ups work in the same chat. “Break that out by branch” is better than starting over.",
            "Inventory and some warehouse numbers are as of the latest snapshot. Year/month filters do not apply there.",
            "Workspace → Data freshness shows when this tenant’s extract landed. Mike does not narrate sync gaps.",
            "If the answer looks off, confirm you are on the right tenant, then open Data freshness, then open the named dash.",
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
            "“Ask Mike is not available for this user or tenant.” — Sign in, pick a tenant, and confirm User Master granted Ask Mike. CRM Ask Mike also requires the CRM product on this tenant.",
            "The drawer never appears. — You are on a page that uses the BI sidebar, you are not collapsed past the button, and you have the Ask Mike grant. Refresh after a permission change.",
            "“Ask a question first.” — The box was empty. Type or dictate, then Ask Mike.",
            "Credentials / “no model” errors. — Ask an admin. This is a company setup issue, not your question.",
            "Mike could not reach the dashboards. — Use Retry. If it repeats, open the matching dash from the sidebar; the dash may still load.",
            "Wrong product. — BI questions in CRM (or collections questions in BI) get a polite redirect. Use the logo menu to switch to Ask Mike BI, Ask Mike CRM, or Ask Mike Collections.",
            "Voice does nothing. — Use a browser that supports dictation, allow the microphone, or type. “Microphone blocked” means the browser denied mic access.",
            "Saved list is empty or errors. — You can still ask live questions. Saved prompts need the same Ask Mike access and a working connection.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Still stuck?",
          text: "Open the module tab in this Help page for the dash you care about, or open Workspace → Data freshness if the books look a day behind. Help is for how to use the product — it does not change permissions or data.",
        },
      ],
    },
  ],
};
