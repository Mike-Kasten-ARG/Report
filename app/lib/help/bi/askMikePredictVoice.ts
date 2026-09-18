import type { HelpArticle } from "../types";

export const ASK_MIKE_PREDICT_VOICE_ARTICLE: HelpArticle = {
  slug: "ask-mike-predict-voice",
  title: "Ask Mike, Predict, and Voice",
  summary:
    "The BI drawer has Ask, Predict, Voice, and Saved. Ask quotes booked dashes. Predict is labeled forecasts. Voice dictates into the box. Start with Ask Mike First if you are new.",
  sections: [
    {
      id: "what-it-is",
      heading: "What this article covers",
      blocks: [
        {
          type: "p",
          text: "Ask Mike First is the featured “when to ask” guide. This page is the how-to for the three controls in the Ask Mike BI drawer: Ask, Predict, and Voice — plus Saved. The drawer is the sidebar button (it says AI when the rail is collapsed) or the large Home card.",
        },
        {
          type: "ul",
          items: [
            "Ask — Mike queries live dashes and quotes booked numbers (MTD, YTD, as-of inventory, open AR).",
            "Predict — Mike returns labeled forecasts: confidence, drivers, and one action. The drawer says Forecasts — not facts. Each row has a Prediction chip.",
            "Voice — tap Voice to dictate. Listening… tap to stop. Allow the microphone when the browser asks.",
            "Saved — keep a prompt, pin it, rerun it, or schedule email. You can store Ask or Predict mode.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Where Predict exists",
          text: "Ask Mike BI and Ask Mike CRM have Ask and Predict. Ask Mike Collections stays on Ask only. This Help article is the BI drawer. CRM Predict is documented on the Ask Mike CRM tab.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use Ask versus Predict versus Voice",
      blocks: [
        {
          type: "ul",
          items: [
            "Ask — you want a booked KPI: YTD GP%, overdue AR versus AP, inventory value, fill rate, open PO dollars.",
            "Predict — you want SKUs forecast to stock out, or accounts that look like churn. Morning Brief Forecasts — not facts chips also open Predict.",
            "Voice — you are on a phone or you would rather talk than type. Voice only fills the box; you still press Ask Mike (or use Predict).",
            "Saved — you ask the same question every week and want to pin it or email it.",
          ],
        },
      ],
    },
    {
      id: "how-to-ask",
      heading: "How to Ask",
      blocks: [
        {
          type: "ol",
          items: [
            "Leave the drawer on Ask (not Predict).",
            "Say the metric and the window. Name the customer, vendor, SKU, product line, or salesman when you have one.",
            "Press Enter to send. Shift+Enter starts a new line. Or tap a starter chip.",
            "Read the source chips under the answer. They open the dash that produced the number.",
          ],
        },
        {
          type: "ul",
          items: [
            "Strong: “What is YTD GP% on invoices?”",
            "Strong: “How much AR is overdue versus AP overdue?”",
            "Weaker: “Tell me everything about sales.”",
          ],
        },
      ],
    },
    {
      id: "how-to-predict",
      heading: "How to Predict",
      blocks: [
        {
          type: "ol",
          items: [
            "Click Predict in the drawer. The mode chip switches. Help “Ask this” buttons that mention stock out / forecast / prediction also open Predict.",
            "The drawer loads forecast groups for the current sidebar filters. Disclaimer copy is Forecasts — not facts (or the nightly-books line from Morning Brief).",
            "Ask a follow-up in Predict if you need drivers. Or click a Morning Brief forecast’s Ask why.",
            "Never treat a Prediction as invoiced or as a booked stockout. Open Inventory Shorts or the named dash for the books.",
          ],
        },
        {
          type: "callout",
          tone: "tip",
          title: "Save Predict separately",
          text: "Saved has a Predict mode checkbox. A Custom Brief prompt with a Predict badge was stored that way — treat the emailed answer as a forecast.",
        },
      ],
    },
    {
      id: "how-to-voice",
      heading: "How to use Voice",
      blocks: [
        {
          type: "ol",
          items: [
            "Open the drawer. Tap Voice (hint: Tap to dictate).",
            "Allow the microphone if the browser asks.",
            "Speak. The box fills as you talk. Tap Stop when the hint says Listening… tap to stop.",
            "Edit the text if needed, then Ask Mike — or switch Predict first.",
          ],
        },
        {
          type: "ul",
          items: [
            "Voice dictation is not available in this browser — type instead. Use a browser that supports speech recognition.",
            "Microphone blocked. Allow mic access in the browser, then try again. — the site was denied the mic.",
            "Voice does not send the question by itself. It only dictates.",
          ],
        },
      ],
    },
    {
      id: "what-you-cannot",
      heading: "What you cannot do",
      blocks: [
        {
          type: "ul",
          items: [
            "Invent a number in Ask, or turn a forecast into a booked fact.",
            "Use Predict inside Ask Mike Collections — that product hides Predict.",
            "Talk about CRM pipeline from BI Predict, or BI inventory from CRM. Switch products in the logo menu.",
            "Change invoices, inventory, or Workspace settings from the drawer.",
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
              title: "Booked Ask",
              prompt: "What is YTD GP% on invoices?",
              why: "Ask mode — Invoice Dash KPIs for the sidebar window.",
            },
            {
              title: "Company health",
              prompt: "How healthy is the company this morning?",
              why: "Ask — same framing as Morning Brief Mike Says.",
            },
            {
              title: "Stockout forecast",
              prompt: "Which SKUs are forecast to stock out, and what else is a prediction this morning?",
              why: "Opens Predict. Every line is a forecast, not a booked stockout.",
            },
            {
              title: "Churn-looking accounts",
              prompt: "Which accounts look like churn, and what should I do next?",
              why: "Predict — labeled, not a booked cancel.",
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
            "Check Filters before you Ask or Predict. Mike uses year, month, salesman, branch, product line, and price group.",
            "Inventory questions are as-of the extract even in Ask. Year/month do not rewind stock.",
            "Morning Brief Ask why on a forecast already sets Predict.",
            "Saved + Schedule uses the same ~15-minute mail job as Morning Brief.",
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
            "Ask Mike is not available for this user or tenant. — Sign in, pick a tenant, confirm the Ask Mike grant.",
            "The drawer never appears. — You are on a BI page, not collapsed past the button, and you have the grant. Refresh after a permission change.",
            "Credentials / no model. — Ask an admin. Not your question wording.",
            "Could not load forecasts. — Retry Predict. Ask mode may still work.",
            "Voice does nothing / unsupported. — Type. Wrong browser or no speech API.",
            "Microphone blocked. — Allow mic for this site, then tap Voice again.",
          ],
        },
      ],
    },
  ],
};
