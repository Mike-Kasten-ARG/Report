/**
 * Ask Mike CRM homepage catalog — Ask/Predict wedge, KPI strip, launch cards, next actions.
 * Pure / client-safe. Server load lives in loadHomepage.ts.
 * Sellability polish only: reuse Ask Mike CRM + Predict. No Collections chrome. No Hermes.
 */

import type { IconName } from "../icons";
import { CRM_ACCOUNTS_HREF } from "./accountsRoutes";
import { formatCrmMoney } from "./opportunityModel";
import { conversionRatePct, formatConversionPct } from "./quoteConversion";
import type { OpenOpportunitiesDash } from "./opportunitiesDash";
import { CRM_OPPORTUNITIES_DASH_HREF, CRM_OPPORTUNITIES_HREF, CRM_QUOTES_HREF } from "./opportunityRoutes";
import { CRM_PROSPECT_STATUS_OPEN } from "./prospectModel";
import { CRM_AUDIT_HREF, CRM_COACHING_HREF, CRM_CONTACTS_HREF, CRM_HOME_HREF, CRM_ROUTE_HREF, CRM_TODAY_HREF } from "./nav";

export const CRM_NEW_PROSPECT_DAYS = 30;

/** Grounded book question — opens Ask Mike CRM (not Predict, not Collections). */
export const CRM_HOMEPAGE_ASK_BOOK_QUESTION =
  "What should I know about this book — credit hold, open prospects, pipeline, and quotes?";

export const CRM_HOMEPAGE_HERO =
  "Ask your book or Predict the pipeline — then work the desks this tenant can use.";

export type CrmHomepageWedgeCta = {
  id: string;
  label: string;
  hint: string;
  question: string;
  predict?: boolean;
};

export type CrmHomepageWedge = {
  kicker: string;
  title: string;
  blurb: string;
  ask: CrmHomepageWedgeCta;
  predict: CrmHomepageWedgeCta;
};

export function crmHomepageWedge(): CrmHomepageWedge {
  return {
    kicker: "Ask your book",
    title: "Ask Mike + Predict",
    blurb:
      "Ask the live tenant book, or Predict slip, expiry, and stalls. Pipeline KPIs and desks sit underneath.",
    ask: {
      id: "ask-your-book",
      label: "Ask your book",
      hint: "Accounts, pipeline, quotes, prospects, and what just changed.",
      question: CRM_HOMEPAGE_ASK_BOOK_QUESTION,
    },
    predict: {
      id: "predict",
      label: "Predict",
      hint: "Pipeline slip, quote expiry, credit-hold stall, stalled prospects, contact gaps.",
      question: "",
      predict: true,
    },
  };
}

export type CrmHomepageKpis = {
  openOpportunities: number | null;
  pipelineAmount: number | null;
  weightedPipelineAmount: number | null;
  openProspects: number | null;
  newProspects: number | null;
  quotes: number | null;
  quotesConverted: number | null;
};

export type CrmHomepageKpiCard = {
  id: string;
  title: string;
  value: string;
  subtitle: string;
  href: string;
};

export type CrmHomepageTile = {
  id: "accounts" | "contacts" | "prospects" | "opportunities" | "quotes" | "today" | "route" | "audit" | "coaching" | "ask-mike";
  name: string;
  href: string;
  icon: IconName;
  blurb: string;
  metric?: string;
  metricLabel?: string;
  askMike?: boolean;
};

export type CrmHomepageAction = {
  id: string;
  label: string;
  href?: string;
  askMike?: boolean;
  predict?: boolean;
  question?: string;
};

export function emptyCrmHomepageKpis(): CrmHomepageKpis {
  return {
    openOpportunities: null,
    pipelineAmount: null,
    weightedPipelineAmount: null,
    openProspects: null,
    newProspects: null,
    quotes: null,
    quotesConverted: null,
  };
}

export function formatCrmHomepageCount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return String(Math.round(value));
}

export function formatCrmHomepageMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return formatCrmMoney(value);
}

export function isOpenProspectStatus(status?: string | null): boolean {
  const text = String(status == null ? "" : status).trim().toLowerCase();
  return !text || text === CRM_PROSPECT_STATUS_OPEN;
}

export function isNewProspect(createdAt: string | null | undefined, now: Date): boolean {
  const created = Date.parse(String(createdAt || ""));
  if (!Number.isFinite(created)) return false;
  const age = now.getTime() - created;
  return age >= 0 && age <= CRM_NEW_PROSPECT_DAYS * 86400000;
}

export function buildCrmHomepageKpis(opts: {
  dash?: OpenOpportunitiesDash | null;
  prospects?: Array<{ status?: string | null; createdAt?: string | null }> | null;
  quotes?: Array<{ status?: string | null }> | null;
  quotesCount?: number | null;
  quotesConverted?: number | null;
  now?: Date;
}): CrmHomepageKpis {
  const kpis = emptyCrmHomepageKpis();
  if (opts.dash) {
    kpis.openOpportunities = opts.dash.totalOpen.count;
    kpis.pipelineAmount = opts.dash.totalOpen.amount;
    kpis.weightedPipelineAmount = opts.dash.weightedPipeline.amount;
  }
  if (opts.prospects) {
    const now = opts.now || new Date();
    let open = 0;
    let fresh = 0;
    for (let i = 0; i < opts.prospects.length; i++) {
      const row = opts.prospects[i];
      if (isOpenProspectStatus(row.status)) open += 1;
      if (isNewProspect(row.createdAt, now)) fresh += 1;
    }
    kpis.openProspects = open;
    kpis.newProspects = fresh;
  }
  if (opts.quotesCount != null && Number.isFinite(opts.quotesCount)) {
    kpis.quotes = opts.quotesCount;
  } else if (opts.quotes) {
    kpis.quotes = opts.quotes.length;
  }
  if (opts.quotesConverted != null && Number.isFinite(opts.quotesConverted)) {
    kpis.quotesConverted = opts.quotesConverted;
  }
  return kpis;
}

export function crmHomepageKpiCards(kpis: CrmHomepageKpis): CrmHomepageKpiCard[] {
  const newProspects = formatCrmHomepageCount(kpis.newProspects);
  return [
    {
      id: "open-opps",
      title: "Open opportunities",
      value: formatCrmHomepageCount(kpis.openOpportunities),
      subtitle: "Lead and Quote on Manager Dashboard.",
      href: CRM_OPPORTUNITIES_DASH_HREF,
    },
    {
      id: "pipeline",
      title: "Pipeline $",
      value: formatCrmHomepageMoney(kpis.pipelineAmount),
      subtitle: "Total open opportunity amount.",
      href: CRM_OPPORTUNITIES_DASH_HREF,
    },
    {
      id: "weighted",
      title: "Weighted pipeline",
      value: formatCrmHomepageMoney(kpis.weightedPipelineAmount),
      subtitle: "Stage weights, or row probability when set.",
      href: CRM_OPPORTUNITIES_DASH_HREF,
    },
    {
      id: "prospects",
      title: "Open prospects",
      value: formatCrmHomepageCount(kpis.openProspects),
      subtitle:
        kpis.newProspects == null
          ? "Not accounts yet — create from Accounts."
          : newProspects + (kpis.newProspects === 1 ? " new in the last 30 days." : " new in the last 30 days."),
      href: CRM_ACCOUNTS_HREF,
    },
    {
      id: "quotes",
      title: "Quotes",
      value: formatCrmHomepageCount(kpis.quotes),
      subtitle:
        kpis.quotes == null
          ? "Warehouse quotes — open, expired, converted."
          : kpis.quotes === 0
            ? "No warehouse quotes in this book."
            : kpis.quotesConverted == null
              ? "Warehouse quotes — open, expired, converted."
              : formatConversionPct(conversionRatePct(kpis.quotesConverted, kpis.quotes)) +
                " converted · warehouse quote book.",
      href: CRM_QUOTES_HREF,
    },
  ];
}

export function crmHomepageTiles(kpis: CrmHomepageKpis, opts?: { showCoaching?: boolean }): CrmHomepageTile[] {
  const tiles: CrmHomepageTile[] = [
    {
      id: "accounts",
      name: "Accounts",
      href: CRM_ACCOUNTS_HREF,
      icon: "building-2",
      blurb: "Search the book, open an account, or create a prospect.",
    },
    {
      id: "contacts",
      name: "Contacts",
      href: CRM_CONTACTS_HREF,
      icon: "user",
      blurb: "People on accounts — email, phone, job title, and hygiene.",
    },
    {
      id: "prospects",
      name: "Prospects",
      href: CRM_ACCOUNTS_HREF,
      icon: "sprout",
      blurb: "Companies that are not accounts yet. Create from Accounts.",
      metric: formatCrmHomepageCount(kpis.openProspects),
      metricLabel: "open",
    },
    {
      id: "opportunities",
      name: "Pipeline",
      href: CRM_OPPORTUNITIES_HREF,
      icon: "trending-up",
      blurb: "Working board and open deal list — Lead to Quote to Won or Lost.",
      metric: formatCrmHomepageCount(kpis.openOpportunities),
      metricLabel: "open",
    },
    {
      id: "quotes",
      name: "Quotes",
      href: CRM_QUOTES_HREF,
      icon: "receipt",
      blurb: "Quotes on opportunities. Open a row to work the deal.",
      metric: formatCrmHomepageCount(kpis.quotes),
      metricLabel: "in book",
    },
    {
      id: "today",
      name: "Today",
      href: CRM_TODAY_HREF,
      icon: "map-pin",
      blurb: "Today’s calls and follow-ups on the phone.",
    },
    {
      id: "route",
      name: "Route",
      href: CRM_ROUTE_HREF,
      icon: "map-pin",
      blurb: "Day’s and nearby stops — call, voice note, log the visit.",
    },
    {
      id: "audit",
      name: "Audit",
      href: CRM_AUDIT_HREF,
      icon: "clipboard-list",
      blurb: "Creates, wins, and losses — what just changed.",
    },
    {
      id: "ask-mike",
      name: "Ask Mike",
      href: CRM_HOME_HREF,
      icon: "sparkles",
      blurb: "Ask your book, or Predict slip, expiry, and stalls.",
      askMike: true,
    },
  ];
  if (opts && opts.showCoaching) {
    tiles.splice(tiles.length - 1, 0, {
      id: "coaching",
      name: "Coaching",
      href: CRM_COACHING_HREF,
      icon: "trophy",
      blurb: "Conversion, coverage, stale deals, follow-up compliance, and the team leaderboard.",
    });
  }
  return tiles;
}

export function crmHomepageActions(opts?: { showCoaching?: boolean }): CrmHomepageAction[] {
  const wedge = crmHomepageWedge();
  const actions: CrmHomepageAction[] = [
    { id: "ask", label: wedge.ask.label, askMike: true, question: wedge.ask.question },
    { id: "predict", label: wedge.predict.label, askMike: true, predict: true, question: wedge.predict.question },
    { id: "today", label: "Today’s follow-ups", href: CRM_TODAY_HREF },
    { id: "route", label: "Work the route", href: CRM_ROUTE_HREF },
    { id: "pipeline", label: "Work the pipeline", href: CRM_OPPORTUNITIES_HREF },
    { id: "dash", label: "Manager Dashboard", href: CRM_OPPORTUNITIES_DASH_HREF },
    { id: "quotes", label: "Review quotes", href: CRM_QUOTES_HREF },
    { id: "prospect", label: "Add a prospect", href: CRM_ACCOUNTS_HREF },
    { id: "audit", label: "What changed", href: CRM_AUDIT_HREF },
  ];
  if (opts && opts.showCoaching) {
    actions.splice(3, 0, { id: "coaching", label: "Coach the book", href: CRM_COACHING_HREF });
  }
  return actions;
}

export function crmHomepageTileIds(tiles: CrmHomepageTile[]): string[] {
  return tiles.map(function (tile) {
    return tile.id;
  });
}
