/**
 * End-user Help IA. Module tabs come from the live sidebar + product switcher.
 * Do not invent module names. Append articles on a module; do not add a
 * parallel taxonomy.
 */

import { COLLECTIONS_PRODUCT_NAME, CRM_PRODUCT_NAME } from "../brand";
import { COLLECTIONS_NAV } from "../collections/routes";
import { CRM_NAV } from "../crm/nav";
import { ASK_MIKE_TAB_ID, MASTER_SETTINGS_TAB_ID, NAV_SECTIONS } from "../nav/tabs";
import { PRODUCTS } from "../products";
import { ASK_MIKE_FIRST_ARTICLE } from "./askMikeFirst";
import type { HelpArticle, HelpLocation, HelpModule, HelpScreen, HelpSection } from "./types";

export const HELP_BASE_PATH = "/settings/help";

export const HELP_ASK_MIKE_MODULE_ID = ASK_MIKE_TAB_ID;

export const HELP_ASK_MIKE_FIRST_SLUG = ASK_MIKE_FIRST_ARTICLE.slug;

const HOME_BLURBS: Record<string, string> = {
  "executive-overview": "Start the day with the CEO decision cockpit.",
  settings: "Themes, Inform NTE data freshness, the workspace audit trail, and this Help desk.",
  "mikes-360": "Customer, vendor, salesman, product, and product line 360 views.",
  "mikes-report-builder": "Report Builder and Dashboard Builder in one studio.",
  "invoice-dash": "Revenue, margin, trends, variance, and customer mix.",
  "returns-dash": "Returns by customer, product, and line.",
  "gl-dash": "P&L, cash flow, budgets, and ratios.",
  "ar-ap-dash": "Open and paid AR/AP, plus month-over-month.",
  "inventory-dash": "On-hand value, shorts, and inventory MoM.",
  "operations-dash": "Backorders, writers, cycle times, warehouse.",
  "purchasing-dash": "Open POs, receipts, vendors, late inbound.",
  "open-order-dash": "Open orders, quotes, and customer backlog.",
  "executive-scorecards": "Customer, vendor, and sales scorecards.",
  "executive-scorecard-sliders": "Tune scorecard sliders and weights.",
  briefing: "Morning brief delivery and briefing settings.",
};

function overviewArticle(opts: {
  title: string;
  summary: string;
  paragraphs: string[];
  tips?: string[];
}): HelpArticle {
  const sections: HelpSection[] = [
    {
      id: "overview",
      heading: "What this module is for",
      blocks: opts.paragraphs.map(function (text) {
        return { type: "p" as const, text: text };
      }),
    },
  ];
  if (opts.tips && opts.tips.length) {
    sections.push({
      id: "tips",
      heading: "Good to know",
      blocks: [{ type: "ul" as const, items: opts.tips }],
    });
  }
  return {
    slug: "overview",
    title: opts.title,
    summary: opts.summary,
    sections: sections,
  };
}

function screensFrom(rows: { name: string; path: string }[]): HelpScreen[] {
  const out: HelpScreen[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push({ name: rows[i].name, path: rows[i].path });
  }
  return out;
}

function navModule(section: (typeof NAV_SECTIONS)[number], articles: HelpArticle[]): HelpModule {
  return {
    id: section.id,
    name: section.name,
    blurb: HOME_BLURBS[section.id] || "Open this workspace.",
    openHref: section.href,
    openKind: "page",
    tabId: section.id,
    productId: "bi",
    screens: screensFrom(section.subtabs.length ? section.subtabs : [{ name: section.name, path: section.href }]),
    articles: articles,
  };
}

const ASK_MIKE_MODULE: HelpModule = {
  id: HELP_ASK_MIKE_MODULE_ID,
  name: "Ask Mike",
  blurb: "Ask a question across the business in plain English.",
  openHref: HELP_BASE_PATH + "/" + HELP_ASK_MIKE_MODULE_ID + "/" + HELP_ASK_MIKE_FIRST_SLUG,
  openKind: "ask-mike",
  tabId: ASK_MIKE_TAB_ID,
  productId: "bi",
  screens: [],
  articles: [ASK_MIKE_FIRST_ARTICLE],
};

const MODULE_OVERVIEWS: Record<string, HelpArticle> = {
  "executive-overview": overviewArticle({
    title: "Morning Brief",
    summary: "The CEO decision cockpit to start the day.",
    paragraphs: [
      "Morning Brief is the first item in the sidebar. Use it to see company health before you open Invoice, AR/AP, or a 360.",
      "Custom Brief lets you attach saved Ask Mike prompts to the morning email. Briefing settings (further down the sidebar) control delivery.",
    ],
    tips: [
      "Card chips can open a dash or Ask Mike with a “why” question already filled in.",
      "Sidebar year, month, branch, and salesman apply to the brief.",
    ],
  }),
  "invoice-dash": overviewArticle({
    title: "Invoice Dash",
    summary: "Revenue, margin, trends, variance, and customer mix.",
    paragraphs: [
      "Invoice Dash is the sales book: merchandise dollars, invoice count, GP%, mix, and variance versus last year.",
      "Start on Overview, then use Detail, Margin, Trends, or Variance when you need the next cut. Ask Mike First if you only need one KPI.",
    ],
  }),
  "returns-dash": overviewArticle({
    title: "Returns Dash",
    summary: "Returns by customer, product, and line.",
    paragraphs: [
      "Returns Dash shows return dollars and lines for the sidebar window. Use it when credits or reverse invoices are the question.",
      "Mike can name top return customers. Open this dash when you need the full list.",
    ],
  }),
  "gl-dash": overviewArticle({
    title: "GL Dash",
    summary: "P&L, cash flow, budgets, and ratios.",
    paragraphs: [
      "GL Dash is the general ledger view: net sales, cash flow, budgets, raw GL, and financial ratios.",
      "Ask Mike for a ratio or net sales figure. Open Budgets here when you are importing or editing a budget.",
    ],
  }),
  "ar-ap-dash": overviewArticle({
    title: "AR/AP Dash",
    summary: "Open and paid AR/AP, plus month-over-month.",
    paragraphs: [
      "AR/AP Dash is the accounting book for receivables and payables — open, paid, and month-over-month.",
      "Ask Mike “How much AR is overdue versus AP overdue?” when you want the headline. Collections (a separate product) is for chase work, letters, and promises.",
    ],
  }),
  "open-order-dash": overviewArticle({
    title: "Open Order Dash",
    summary: "Open orders, quotes, and customer backlog.",
    paragraphs: [
      "Open Order Dash is booked-but-not-invoiced work: open orders, open quotes, and backlog by customer.",
      "CRM quotes live in Ask Mike CRM. This dash is the BI order book.",
    ],
  }),
  "inventory-dash": overviewArticle({
    title: "Inventory Dash",
    summary: "On-hand value, shorts, GMROI, and inventory MoM.",
    paragraphs: [
      "Inventory Dash is an as-of snapshot from the Inform NTE extract — not a dated invoice ledger. Year and month in the sidebar do not change on-hand.",
      "Use Overview and Value for dollars, GMROI / Turns for productivity, Shorts for at-risk SKUs, and MoM for movement.",
    ],
    tips: ["Check Workspace → Data freshness if on-hand looks a day behind."],
  }),
  "operations-dash": overviewArticle({
    title: "Operations Dash",
    summary: "Fill rate, backorders, writers, cycle times, warehouse.",
    paragraphs: [
      "Operations Dash is fill and flow: backorders, writers, cycle times, and warehouse exceptions.",
      "Ask Mike for fill rate and the backorder picture, then open the matching subtab to work the list.",
    ],
  }),
  "purchasing-dash": overviewArticle({
    title: "Purchasing Dash",
    summary: "Open POs, receipts, vendors, late inbound.",
    paragraphs: [
      "Purchasing Dash is inbound supply: open purchase orders, receipts, vendor performance, and late inbound.",
      "Ask Mike for open PO dollars and late inbound. Open this dash to act on a vendor or PO.",
    ],
  }),
  "executive-scorecards": overviewArticle({
    title: "Executive Scorecards",
    summary: "Customer, vendor, sales, and salesperson grades.",
    paragraphs: [
      "Executive Scorecards grade the book using the sidebar filters and the slider mix from Executive Scorecard Sliders.",
      "Ask Mike for a grade or a 360 health read. Open Sliders when you need to change weights.",
    ],
  }),
  "mikes-360": overviewArticle({
    title: "Mike's 360 Data",
    summary: "One entity, one health read, one next step.",
    paragraphs: [
      "Mike's 360 is a deep dive on one customer, vendor, salesman, product, or product line.",
      "Ask Mike “How healthy is this customer and what should I do next?” when an entity is already selected. Open the 360 when you want the full brief on screen.",
    ],
  }),
  "mikes-report-builder": overviewArticle({
    title: "Mike's Builder",
    summary: "Report Builder and Dashboard Builder in one studio.",
    paragraphs: [
      "Mike's Builder is where you assemble a report or a live dashboard from KPIs, charts, tables, notes, and Ask Mike cards.",
      "Ask Mike can propose blocks in Report Builder and summarize a dashboard. He does not replace Save or layout editing.",
    ],
  }),
  settings: overviewArticle({
    title: "Workspace",
    summary: "Themes, data freshness, audit trail, and Help.",
    paragraphs: [
      "Workspace is available to every signed-in tenant user. It is not a User Master checkbox.",
      "Themes change the dark shell for your user. Data freshness shows when this tenant’s Inform NTE extract landed (America/New_York). Audit Trail lists who changed settings, users, imports, or exports in this tenant.",
      "This Help desk lives here so you can read articles without a special grant.",
    ],
  }),
  "executive-scorecard-sliders": overviewArticle({
    title: "Executive Scorecard Sliders",
    summary: "Tune the weights behind Executive Scorecards.",
    paragraphs: [
      "Sliders set how much each statistic counts on the Customer, Vendor, Sales, and Salesperson scorecards.",
      "Change weights here, then read the grade on Executive Scorecards. Ask Mike quotes the current mix; he does not move sliders.",
    ],
  }),
  briefing: overviewArticle({
    title: "Briefing settings",
    summary: "Morning Brief delivery and Custom Brief prompts.",
    paragraphs: [
      "Briefing settings control who gets the Morning Brief email and which saved Ask Mike prompts ride along on Custom Brief.",
      "You need Ask Mike access to attach or edit those prompts. The brief itself still sends on the tenant schedule.",
    ],
  }),
};

const CRM_PRODUCT = PRODUCTS.filter(function (row) {
  return row.id === "crm";
})[0];

const COLLECTIONS_PRODUCT = PRODUCTS.filter(function (row) {
  return row.id === "collections";
})[0];

const CRM_MODULE: HelpModule = {
  id: "crm",
  name: CRM_PRODUCT_NAME,
  blurb: "Accounts, contacts, pipeline, quotes, activity, and audit.",
  openHref: CRM_PRODUCT ? CRM_PRODUCT.href : "/crm",
  openKind: "page",
  productId: "crm",
  screens: screensFrom(CRM_NAV),
  articles: [
    overviewArticle({
      title: "Ask Mike CRM",
      summary: "Accounts, contacts, prospects, pipeline, quotes, and audit.",
      paragraphs: [
        "Ask Mike CRM is a separate product in the logo menu — not a BI sidebar row. Your tenant must have CRM enabled.",
        "Use Accounts, Contacts, Opportunities, Activity, and Audit in the CRM header. Create Prospect lives on Accounts. Ask Mike CRM answers pipeline, quotes, credit hold, and what just changed — not BI sales or Collections aging.",
      ],
      tips: [
        "Open Ask Mike from the CRM header. Starters include open pipeline, quotes out, credit hold, open prospects, and what changed.",
        "Predict in CRM is for slip / expire / stall forecasts, not booked pipeline.",
      ],
    }),
  ],
};

const COLLECTIONS_MODULE: HelpModule = {
  id: "collections",
  name: COLLECTIONS_PRODUCT_NAME,
  blurb: "Aging, promises, letters, and follow-up work.",
  openHref: COLLECTIONS_PRODUCT ? COLLECTIONS_PRODUCT.href : "/collections/homepage",
  openKind: "page",
  productId: "collections",
  screens: screensFrom(COLLECTIONS_NAV),
  articles: [
    overviewArticle({
      title: "Ask Mike Collections",
      summary: "Aging, task list, promises, letters, and follow-ups.",
      paragraphs: [
        "Ask Mike Collections is a separate product in the logo menu. Your tenant must have Collections enabled.",
        "This Help tab is a map of the Collections screens. Day-to-day collections work — aging cards, letters, and promises — lives in that product, not in BI AR/AP Dash.",
        "Ask Mike on Collections stays on past-due, broken promise-to-pay, chase-today, letter status, and calendar follow-ups.",
      ],
    }),
  ],
};

function biHelpModules(): HelpModule[] {
  const out: HelpModule[] = [];
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    const section = NAV_SECTIONS[i];
    if (section.id === MASTER_SETTINGS_TAB_ID) continue;
    const article = MODULE_OVERVIEWS[section.id];
    if (!article) continue;
    out.push(navModule(section, [article]));
  }
  return out;
}

export const HELP_MODULES: HelpModule[] = [ASK_MIKE_MODULE].concat(biHelpModules()).concat([CRM_MODULE, COLLECTIONS_MODULE]);

export function helpModuleHref(moduleId: string): string {
  return HELP_BASE_PATH + "/" + moduleId;
}

export function helpArticleHref(moduleId: string, slug: string): string {
  return HELP_BASE_PATH + "/" + moduleId + "/" + slug;
}

export function helpModuleById(moduleId: string): HelpModule | null {
  const id = String(moduleId || "").trim();
  for (let i = 0; i < HELP_MODULES.length; i++) {
    if (HELP_MODULES[i].id === id) return HELP_MODULES[i];
  }
  return null;
}

export function featuredArticle(module: HelpModule): HelpArticle {
  for (let i = 0; i < module.articles.length; i++) {
    if (module.articles[i].featured) return module.articles[i];
  }
  return module.articles[0];
}

export function helpArticle(module: HelpModule, slug: string): HelpArticle | null {
  const key = String(slug || "").trim();
  for (let i = 0; i < module.articles.length; i++) {
    if (module.articles[i].slug === key) return module.articles[i];
  }
  return null;
}

export function featuredHelpLocation(): HelpLocation {
  return {
    module: ASK_MIKE_MODULE,
    article: ASK_MIKE_FIRST_ARTICLE,
  };
}

export function resolveHelpLocation(moduleId?: string, articleSlug?: string): HelpLocation | null {
  if (!moduleId) return featuredHelpLocation();
  const module = helpModuleById(moduleId);
  if (!module || !module.articles.length) return null;
  if (!articleSlug) return { module: module, article: featuredArticle(module) };
  const article = helpArticle(module, articleSlug);
  if (!article) return null;
  return { module: module, article: article };
}

export function helpModuleNames(): string[] {
  return HELP_MODULES.map(function (row) {
    return row.name;
  });
}
