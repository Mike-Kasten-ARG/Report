export type HelpBlock =
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "callout"; tone: "tip" | "note"; title?: string; text: string }
  | {
      type: "examples";
      items: { title: string; prompt: string; why: string }[];
    };

export type HelpSection = {
  id: string;
  heading: string;
  blocks: HelpBlock[];
};

export type HelpArticle = {
  slug: string;
  title: string;
  summary: string;
  featured?: boolean;
  sections: HelpSection[];
};

export type HelpScreen = { name: string; path: string };

export type HelpOpenKind = "page" | "ask-mike";

export type HelpModule = {
  id: string;
  name: string;
  blurb: string;
  openHref: string;
  openKind: HelpOpenKind;
  /** Matching sidebar / User Master tab id when this module is a BI grant. */
  tabId?: string;
  /** Product entitlement: BI, CRM, or Collections. */
  productId: "bi" | "crm" | "collections";
  screens: HelpScreen[];
  articles: HelpArticle[];
};

export type HelpLocation = {
  module: HelpModule;
  article: HelpArticle;
};
