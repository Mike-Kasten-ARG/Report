import type { HelpArticle } from "../types";

/** CRM Help landing. Keep this first in CRM_HELP_ARTICLES so the CRM tab opens here. */
export const CRM_OVERVIEW_ARTICLE: HelpArticle = {
  slug: "overview",
  title: "Ask Mike CRM",
  summary: "Accounts, contacts, prospects, pipeline, quotes, and audit — a separate product from Ask Mike BI.",
  featured: true,
  sections: [
    {
      id: "what-it-is",
      heading: "What this product is for",
      blocks: [
        {
          type: "p",
          text: "Ask Mike CRM is a separate product in the logo menu — not a row in the Ask Mike BI sidebar. Use it to work the customer book, the people on those accounts, companies that are not accounts yet, the open-opportunities pipeline, quotes, and a create / won / lost log.",
        },
        {
          type: "p",
          text: "The CRM header is Home, Accounts, Contacts, Pipeline, Manager Dashboard, Activity, Today, and Audit. Next to the product name, a book-mode badge shows Master · all for an Auth.js Master, Admin · all for a tenant book-master, Manager · full book, or Salesperson · your Inform codes (for example CT+H). Owner chips on Accounts, Pipeline, Manager Dashboard, and Quotes are H, Ct, Sb, and Unassigned — Master is a role, not an owner. Masters can use View as to preview a salesperson, manager, or admin book. Create Prospect lives on Accounts. Quotes open from Home and Pipeline — they are not an extra header tab.",
        },
        {
          type: "callout",
          tone: "note",
          title: "Your tenant, your book",
          text: "CRM only shows the company you are signed into. Switching tenants changes whose accounts and pipeline you see. Mike never mixes companies.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to open CRM",
      blocks: [
        {
          type: "ul",
          items: [
            "You need an account, a credit-hold flag, or the people on that account.",
            "You are capturing a company that is not in the book yet — that is a prospect, created on Accounts.",
            "You are working Lead → Quote → Won or Lost, or reviewing quotes that are still out.",
            "You want today’s calls on the phone (Today), closest-first on Accounts or Contacts (Near me), or YTD vs last year on one account (Variance).",
            "You manage the book and need to see who has not logged a CRM activity this week — that list is on Home and Today for managers and masters only.",
            "You coach the team — conversion, coverage, stale deals, follow-up compliance, and the salesperson leaderboard live on Coaching (/crm/coaching), not the Manager Dashboard.",
            "You want Mike to quote the book or Predict slip / expiry / stall — start on Home (Ask your book / Predict), or open Ask Mike from the CRM header, not the BI sidebar.",
          ],
        },
        {
          type: "p",
          text: "Stay in Ask Mike BI for invoice GP%, inventory, and scorecards. Stay in Ask Mike Collections for aging buckets, letters, and promise-to-pay. CRM will send you there instead of guessing.",
        },
      ],
    },
    {
      id: "how-to-open",
      heading: "How to open Ask Mike CRM",
      blocks: [
        {
          type: "ol",
          items: [
            "Use the logo menu (product switcher) and pick Ask Mike CRM.",
            "Home is the command center — Ask your book and Predict lead, then KPI cards, launch tiles, and next-action chips.",
            "Work from the CRM header tabs. Open Ask Mike in the header, or use the Pipeline desk strip under it (Ask, Predict, Saved, and starter chips).",
            "If CRM is missing from the logo menu, this tenant does not have the CRM product. Ask a master user — that is not a Mike problem.",
          ],
        },
      ],
    },
    {
      id: "catalog",
      heading: "Articles in this Help tab",
      blocks: [
        {
          type: "p",
          text: "Each article is written the same way as Ask Mike First — what the screen is, when to use it, how to work it, what Mike can quote, and when to escalate.",
        },
        {
          type: "ul",
          items: [
            "Accounts — search the book, open a record, credit hold, Customer 360, and YTD variance.",
            "Contacts — people on accounts, filters, create, email / phone / job title, and email hygiene.",
            "Prospects — companies that are not accounts yet. Create from Accounts (+ Create).",
            "Open Opps — KPI dash, account softness, open list, and the Lead / Quote / Won / Lost board.",
            "Quotes — warehouse quote book: open / expired / converted, quote→order conversion, status and $ only, booked SO.",
            "Audit — who added what, and when. Notes stay on Activity.",
            "Today — today’s calls and follow-ups on the phone. Route adds nearby stops, voice notes, and visit outcomes.",
            "Near me — closest account or contact first, using your browser location.",
            "Variance — this account’s YTD vs prior-year YTD on the account, opportunity detail, and Open Opps chips.",
            "Ask Mike / Predict — CRM questions and labeled forecasts (slip, expire, stall).",
            "Coaching — manager workspace: conversion, coverage, stale deals, follow-up compliance, and the team leaderboard.",
          ],
        },
      ],
    },
    {
      id: "what-mike-can",
      heading: "What Mike can do in CRM",
      blocks: [
        {
          type: "p",
          text: "Ask Mike inside CRM answers pipeline, quotes, credit hold, open prospects, and what just changed. He will not quote BI sales, inventory, or Collections aging — switch products for those.",
        },
        {
          type: "ul",
          items: [
            "Open Ask Mike from the CRM header. Starters include open pipeline, quotes out, credit hold, open prospects, and what changed.",
            "Predict in CRM is for slip / expire / stall forecasts, not booked pipeline. The drawer says forecasts are not facts.",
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
            "Stay with Mike — you need a pipeline number, a credit-hold list, or a labeled CRM forecast.",
            "Open the CRM screen — you need to edit a record, mark Won / Lost, add a quote, or scan the full table.",
            "Ask a master user — CRM is missing, or Ask Mike never appears in the CRM header.",
            "Ask your company admin — every CRM question fails with a credentials / “no model” message.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Help does not change data",
          text: "These articles explain how to use Ask Mike CRM. They do not grant access, edit accounts, or refresh the customer extract.",
        },
      ],
    },
  ],
};
