import type { HelpArticle } from "../types";

export const WORKSPACE_ARTICLE: HelpArticle = {
  slug: "workspace",
  title: "Workspace",
  summary:
    "Themes, Data freshness / Import health, Audit Trail, and this Help desk. Workspace is available to every signed-in tenant user — it is not a User Master checkbox.",
  sections: [
    {
      id: "what-it-is",
      heading: "What Workspace is",
      blocks: [
        {
          type: "p",
          text: "Workspace is the file-cabinet section in the Settings group of the Ask Mike BI sidebar. It is always there for a signed-in tenant user. It does not change invoices, inventory, or CRM records. Home copy: Themes, Import health, the workspace audit trail, and Help.",
        },
        {
          type: "ul",
          items: [
            "Themes — /settings/themes — color schemes plus Light appearance.",
            "Data freshness — /settings/freshness — Import health: last-success time, row counts / deltas, and whether Inform domains are fresh, stale, failed, or partial.",
            "Audit Trail — /settings/audit — who changed settings, managed users, imported data, or exported files in this tenant.",
            "Help — /settings/help — this catalog. Ask Mike BI, Ask Mike CRM, and Ask Mike Collections tabs.",
          ],
        },
        {
          type: "callout",
          tone: "note",
          title: "Not Master Settings",
          text: "Master Settings (Tenants, User Master, master Audit Trail) is master-only and is not documented here. If a tab you need is missing, ask a master user to grant it in User Master — that is not a Workspace control.",
        },
      ],
    },
    {
      id: "themes",
      heading: "Themes",
      blocks: [
        {
          type: "p",
          text: "Pick a color scheme or Light. Color schemes apply immediately and are saved to your user account so they come back after refresh. Light is saved on this device only. The selected card shows Active. The product default shows Default until you pick something else. Saving… appears while a color scheme is stored.",
        },
        {
          type: "ul",
          items: [
            "Themes change chrome colors only. They do not change numbers, filters, or permissions.",
            "Each signed-in user has their own theme. Switching tenants does not reset it.",
          ],
        },
      ],
    },
    {
      id: "freshness",
      heading: "Data freshness",
      blocks: [
        {
          type: "p",
          text: "Use this page to trust dashboards after the nightly sync. The page title is Import health. Times show in your local time zone. The hero stamp is last updated, plus an overall pill: Healthy (fresh), Stale, Partial, or Failed. Per-domain cards cover Invoices, AR, AP, Inventory, Customers, Open orders, Purchasing, Quotes, GL, and CRM when that book is configured.",
        },
        {
          type: "ul",
          items: [
            "Healthy — last-success / load / max data timestamps are less than 24 hours old (America/New_York) and required tables have rows. Calendar book-through dates alone are not Fresh. Stale — last extract load is older than 24 hours, or a job has been running longer than 3 hours. Running / Queued — extract log says the job is in progress or waiting.",
            "Partial — a required sibling table is missing, a domain is incomplete, or reconciliation found an obvious key-coverage gap. Failed — a domain is empty while others loaded, or an extract log reported an error.",
            "Each domain shows last-success time, row counts, and deltas versus the last stored snapshot for this tenant. First visit has no delta; refresh later to see the change.",
            "Reconciliation (Expected vs landed) is read-only. It checks expected Inform tables and header/line / customer key coverage. Sample keys may include customer or salesman names — Demo Mode overlays those. Invoice and order numbers stay real.",
            "Inventory, some warehouse numbers, and Morning Brief position cards are as-of this extract. Year/month filters do not rewind inventory.",
            "You cannot trigger a sync from Workspace. If every user on the tenant is a day behind, ask the person who owns the extract.",
            "Mike does not narrate sync gaps. If a number looks off, confirm tenant, then open Data freshness, then open the named dash.",
          ],
        },
      ],
    },
    {
      id: "audit",
      heading: "Audit Trail",
      blocks: [
        {
          type: "p",
          text: "Workspace Audit Trail is a log of who changed settings, managed users, imported data, or exported files in this tenant. Events are kept for operational review (about 90 days). The page says this is not a SIEM. There is no tenant-filter column — you are already scoped to the signed-in company.",
        },
        {
          type: "ul",
          items: [
            "Use it when someone asks “who exported that?” or “who changed briefing recipients?”",
            "It does not list every invoice you viewed. Viewing a dash is not an audit event.",
            "Master users have a separate Audit Trail under Master Settings. That is not this page.",
          ],
        },
      ],
    },
    {
      id: "help",
      heading: "Help",
      blocks: [
        {
          type: "p",
          text: "Help is this desk. Pick Ask Mike BI, Ask Mike CRM, or Ask Mike Collections, then an article. In this module lists live screens for the product. Open Ask Mike (when you have the grant) launches the same drawer as the sidebar.",
        },
        {
          type: "ul",
          items: [
            "Ask Mike First is the featured BI article — start there if you are new to the drawer.",
            "CRM and Collections tabs are maps of those products. Day-to-day chase work and CRM edits do not live in Ask Mike BI.",
            "Help does not change permissions or data.",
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
              title: "Trust the books",
              prompt: "The Morning Brief looks a day behind. What should I check before I escalate?",
              why: "Confirm tenant, then Workspace → Data freshness, then the named dash.",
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
            "Data freshness spinner never ends. — Retry. If it repeats, the freshness API is down; the dashes may still load.",
            "No freshness data returned / domain missing. — That domain may not be on this tenant’s extract. Trust the stamps that do appear.",
            "Healthy vs stale vs partial vs failed. — Green Healthy means last-success is less than 24 hours old — not merely that books run through today. Amber Stale means the load stamp is old or only a book-through date is present. Orange Partial means incomplete tables or a recon gap. Red Failed means an empty or erroring domain while others loaded.",
            "Row delta says no prior snapshot. — Expected on the first open. Refresh later; deltas compare to the last stored snapshot.",
            "Theme does not stick. — Stay signed in; theme is saved to your user. A failed save leaves Saving… then reverts.",
            "Audit looks empty. — There may be no settings/export events in the retention window.",
            "Help article 404. — You are on a slug that is not in the catalog. Open Help and pick an article from the list.",
          ],
        },
      ],
    },
  ],
};
