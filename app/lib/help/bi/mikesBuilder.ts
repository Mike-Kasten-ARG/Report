import type { HelpArticle } from "../types";

export const MIKES_BUILDER_ARTICLE: HelpArticle = {
  slug: "mikes-builder",
  title: "Mike's Builder",
  summary:
    "Report Builder and Dashboard Builder in one studio. Pin live KPI, chart, table, and Ask Mike blocks that read the same tenant dashes. You still cannot invent a number.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Mike's Builder is",
      blocks: [
        {
          type: "p",
          text: "Mike's Builder is one sidebar grant with two subtabs: Report Builder (/mikes-report-builder) and Dashboard Builder (/mikes-builder/dashboards). Home blurb: Report Builder and Dashboard Builder in one studio. Built pages still use the sidebar year / month / salesman / branch when they resolve live data.",
        },
        {
          type: "ul",
          items: [
            "Report Builder — personal and shared reports. Templates such as Executive one-pager. Studio blocks: KPI strip, Chart, Data table, Ask Mike narrative, Scorecard grade, Logo/image, Spacer, Divider, Text.",
            "Dashboard Builder — personal (Only you) and Shared with tenant dashboards. Templates such as Executive snapshot and Sales flash. Widgets: KPI strip, Chart, Data table, Note, Ask Mike.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Ask Mike on a board",
          text: "An Ask Mike card or Summarize with Ask Mike launches a saved or written prompt from the live dashboard. You still need the Ask Mike grant. The card does not grant chat access by itself.",
        },
      ],
    },
    {
      id: "when-to-use",
      heading: "When to use Builder",
      blocks: [
        {
          type: "ul",
          items: [
            "You want a one-pager or a pinned board instead of clicking six dashes every Monday.",
            "You want to schedule a report email or share a dashboard with the tenant.",
            "Stay on the native dash when you need a filter the builder block does not expose (for example Variance downs or Late inbound age).",
          ],
        },
      ],
    },
    {
      id: "how-to-use",
      heading: "How to use it",
      blocks: [
        {
          type: "ol",
          items: [
            "Open Mike's Builder → Report Builder or Dashboard Builder.",
            "Start from a template or a blank studio. Assist chips (for example add YTD sales vs LY by branch, AR aging table, Morning Brief exceptions, Purchasing open book, Sales scorecard grade) insert grounded blocks. Duplicate template names get (2), (3); empty Untitled drafts are reused instead of multiplied.",
            "Preview with the current sidebar filters. Autosave keeps the layout. Share if the tenant should see it; keep Only you for a personal board. Archive a report or dashboard instead of deleting it.",
            "Schedule email or export from Report Builder when you need a recurring send.",
            "On a live dashboard, use an Ask Mike card or Summarize with Ask Mike — same drawer as the rail.",
          ],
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
            "Build a metric the dashes do not compute. Mike and the studio refuse to invent it.",
            "Bypass tab grants. A block that points at Purchasing still needs you (or the viewer) to be allowed to see Purchasing facts.",
            "Replace Briefing settings. Morning Brief email is still configured on /briefing.",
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
              title: "Summarize a board",
              prompt: "Summarize this dashboard the way a Morning Brief would — health, exceptions, and one next step.",
              why: "Best from an Ask Mike card on a Mike's Builder dashboard.",
            },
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
            "Builder missing. — Mike's Builder is a User Master grant (same family as Report Builder).",
            "Ask Mike card does nothing. — Need the Ask Mike grant.",
            "Shared dashboard is empty for a teammate. — They may lack the underlying dash grants, or they are on a different tenant.",
            "Scheduled report did not arrive. — Confirm recipients and that the same 15-minute mail job is healthy; Morning Brief and Ask Mike schedules share that ticker.",
          ],
        },
      ],
    },
  ],
};
