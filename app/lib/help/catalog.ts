/**
 * End-user Help IA. Module tabs are the three live products in the logo switcher:
 * Ask Mike BI, Ask Mike CRM, Ask Mike Collections.
 * Append articles on a module; do not add a parallel taxonomy.
 * Do not import product-auth helpers — Help is Workspace (tenant-always).
 */

import { COLLECTIONS_PRODUCT_NAME, CRM_PRODUCT_NAME, PRODUCT_NAME } from "../brand";
import { COLLECTIONS_LANDING_HREF, COLLECTIONS_NAV } from "../collections/routes";
import { CRM_HOME_HREF, CRM_NAV } from "../crm/nav";
import { MASTER_SETTINGS_TAB_ID, NAV_SECTIONS } from "../nav/tabs";
import { BI_HELP_ARTICLES } from "./bi";
import { ASK_MIKE_FIRST_ARTICLE } from "./askMikeFirst";
import { COLLECTIONS_HELP_ARTICLES } from "./collectionsArticles";
import type { HelpArticle, HelpLocation, HelpModule, HelpScreen, HelpSection } from "./types";

export const HELP_BASE_PATH = "/settings/help";

/** Canonical Help module for Ask Mike BI (product id `bi`). */
export const HELP_ASK_MIKE_MODULE_ID = "bi";

export const HELP_ASK_MIKE_FIRST_SLUG = ASK_MIKE_FIRST_ARTICLE.slug;

/** Older /settings/help/ask-mike/... links resolve to Ask Mike BI. */
const HELP_MODULE_ALIASES: Record<string, string> = {
  "ask-mike": HELP_ASK_MIKE_MODULE_ID,
  "ask-mike-bi": HELP_ASK_MIKE_MODULE_ID,
};

/** Older BI article slugs from the first catalog revision. CRM/Collections unchanged. */
const HELP_BI_ARTICLE_ALIASES: Record<string, string> = {
  "mikes-360": "customer-360",
  "filters-and-tenants": "filters-tenants",
};

export function canonicalHelpArticleSlug(moduleId: string, slug: string): string {
  const key = String(slug || "").trim();
  if (canonicalHelpModuleId(moduleId) !== HELP_ASK_MIKE_MODULE_ID) return key;
  return HELP_BI_ARTICLE_ALIASES[key] || key;
}

function overviewArticle(opts: {
  title: string;
  summary: string;
  paragraphs: string[];
  tips?: string[];
}): HelpArticle {
  const sections: HelpSection[] = [
    {
      id: "overview",
      heading: "What this product is for",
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

function biScreens(): HelpScreen[] {
  const out: HelpScreen[] = [];
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    const section = NAV_SECTIONS[i];
    if (section.id === MASTER_SETTINGS_TAB_ID) continue;
    out.push({ name: section.name, path: section.href });
  }
  return out;
}

const BI_MODULE: HelpModule = {
  id: HELP_ASK_MIKE_MODULE_ID,
  name: PRODUCT_NAME,
  blurb: "Business intelligence — dashes, 360s, builders, and Ask Mike.",
  openHref: "/",
  openKind: "ask-mike",
  productId: "bi",
  screens: biScreens(),
  articles: BI_HELP_ARTICLES,
};

const CRM_MODULE: HelpModule = {
  id: "crm",
  name: CRM_PRODUCT_NAME,
  blurb: "Accounts, contacts, pipeline, quotes, activity, and audit.",
  openHref: CRM_HOME_HREF,
  openKind: "page",
  productId: "crm",
  screens: screensFrom(CRM_NAV),
  articles: [
    overviewArticle({
      title: "Ask Mike CRM",
      summary: "Accounts, contacts, prospects, pipeline, quotes, and audit.",
      paragraphs: [
        "Ask Mike CRM is a separate product in the logo menu — not a row in the Ask Mike BI sidebar.",
        "Use Accounts, Contacts, Opportunities, Activity, and Audit in the CRM header. Create Prospect lives on Accounts.",
        "Ask Mike inside CRM answers pipeline, quotes, credit hold, and what just changed. He will not quote BI sales, inventory, or Collections aging — switch products for those.",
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
  openHref: COLLECTIONS_LANDING_HREF,
  openKind: "page",
  productId: "collections",
  screens: screensFrom(COLLECTIONS_NAV),
  articles: COLLECTIONS_HELP_ARTICLES,
};

export const HELP_MODULES: HelpModule[] = [BI_MODULE, CRM_MODULE, COLLECTIONS_MODULE];

export function helpModuleHref(moduleId: string): string {
  return HELP_BASE_PATH + "/" + canonicalHelpModuleId(moduleId);
}

export function helpArticleHref(moduleId: string, slug: string): string {
  const module = canonicalHelpModuleId(moduleId);
  return HELP_BASE_PATH + "/" + module + "/" + canonicalHelpArticleSlug(module, slug);
}

export function canonicalHelpModuleId(moduleId: string): string {
  const id = String(moduleId || "").trim();
  return HELP_MODULE_ALIASES[id] || id;
}

export function helpModuleById(moduleId: string): HelpModule | null {
  const id = canonicalHelpModuleId(moduleId);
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
  const key = canonicalHelpArticleSlug(module.id, slug);
  for (let i = 0; i < module.articles.length; i++) {
    if (module.articles[i].slug === key) return module.articles[i];
  }
  return null;
}

export function featuredHelpLocation(): HelpLocation {
  return {
    module: BI_MODULE,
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
