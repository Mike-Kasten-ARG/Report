/**
 * Ask Mike Collections homepage catalog — KPI strip, launch cards, next actions.
 * Pure / client-safe. Server load lives in loadHomepage.ts.
 * KPIs come from the existing manager-strip contract (aging, PTP, letters, FUs, over-promise).
 */

import type { IconName } from "../icons";
import type { CollectionsManagerStripPayload, StripCountMetric } from "./managerStrip";
import {
  COLLECTIONS_HOME_HREF,
  COLLECTIONS_LANDING_HREF,
  COLLECTIONS_LETTERHEAD_HREF,
  COLLECTIONS_LETTER_TYPES_HREF,
  COLLECTIONS_LETTERS_HREF,
  COLLECTIONS_NOTES_HREF,
  COLLECTIONS_COLLECTORS_HREF,
  COLLECTIONS_OVER_PROMISE_HREF,
  COLLECTIONS_TASK_LIST_HREF,
} from "./routes";

export type CollectionsHomepageKpis = {
  pastDueAmount: number | null;
  openPtpAmount: number | null;
  openPtpCount: number | null;
  lettersSent: number | null;
  tasksDue: number | null;
  overPromiseCount: number | null;
  overPromiseAmount: number | null;
};

export type CollectionsHomepageKpiCard = {
  id: string;
  title: string;
  value: string;
  subtitle: string;
  href: string;
};

export type CollectionsHomepageTile = {
  id:
    | "aging"
    | "task-list"
    | "collectors"
    | "over-promise"
    | "letters"
    | "letter-types"
    | "letterhead"
    | "notes"
    | "ask-mike";
  name: string;
  href: string;
  icon: IconName;
  blurb: string;
  metric?: string;
  metricLabel?: string;
  askMike?: boolean;
};

export type CollectionsHomepageAction = {
  id: string;
  label: string;
  href?: string;
  askMike?: boolean;
  question?: string;
};

export function emptyCollectionsHomepageKpis(): CollectionsHomepageKpis {
  return {
    pastDueAmount: null,
    openPtpAmount: null,
    openPtpCount: null,
    lettersSent: null,
    tasksDue: null,
    overPromiseCount: null,
    overPromiseAmount: null,
  };
}

export function formatCollectionsHomepageCount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return String(Math.round(value));
}

export function formatCollectionsHomepageMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

function metricNumber(metric: StripCountMetric | null | undefined, key: "count" | "amount"): number | null {
  if (!metric || !metric.available) return null;
  const n = Number(metric[key]);
  return Number.isFinite(n) ? n : null;
}

export function buildCollectionsHomepageKpis(
  strip?: CollectionsManagerStripPayload | null
): CollectionsHomepageKpis {
  const kpis = emptyCollectionsHomepageKpis();
  if (!strip) return kpis;
  if (strip.aging && strip.aging.available) {
    kpis.pastDueAmount = Number.isFinite(strip.aging.totalBalance) ? strip.aging.totalBalance : null;
  }
  kpis.openPtpAmount = metricNumber(strip.openPtp, "amount");
  kpis.openPtpCount = metricNumber(strip.openPtp, "count");
  kpis.lettersSent = metricNumber(strip.lettersSent, "count");
  kpis.tasksDue = metricNumber(strip.overdueFollowUps, "count");
  kpis.overPromiseCount = metricNumber(strip.exceedingPromise, "count");
  kpis.overPromiseAmount = metricNumber(strip.exceedingPromise, "amount");
  return kpis;
}

export function collectionsHomepageKpiCards(kpis: CollectionsHomepageKpis): CollectionsHomepageKpiCard[] {
  const ptpCount = formatCollectionsHomepageCount(kpis.openPtpCount);
  const overAmount = formatCollectionsHomepageMoney(kpis.overPromiseAmount);
  return [
    {
      id: "past-due",
      title: "Open AR $",
      value: formatCollectionsHomepageMoney(kpis.pastDueAmount),
      subtitle: "Open AR on the aging dashboard.",
      href: COLLECTIONS_HOME_HREF,
    },
    {
      id: "open-ptp",
      title: "Open PTP",
      value: formatCollectionsHomepageMoney(kpis.openPtpAmount),
      subtitle:
        kpis.openPtpCount == null
          ? "Promise-to-pay still open."
          : ptpCount + (kpis.openPtpCount === 1 ? " open promise." : " open promises."),
      href: COLLECTIONS_TASK_LIST_HREF + "?view=calendar",
    },
    {
      id: "letters-sent",
      title: "Print packs",
      value: formatCollectionsHomepageCount(kpis.lettersSent),
      subtitle: "Print packs in letter history.",
      href: COLLECTIONS_LETTERS_HREF,
    },
    {
      id: "tasks-due",
      title: "Tasks due",
      value: formatCollectionsHomepageCount(kpis.tasksDue),
      subtitle: "Overdue follow-ups on the calendar.",
      href: COLLECTIONS_TASK_LIST_HREF + "?view=calendar",
    },
    {
      id: "over-promise",
      title: "Over-promise",
      value: formatCollectionsHomepageCount(kpis.overPromiseCount),
      subtitle:
        kpis.overPromiseAmount == null
          ? "Invoices whose open AR exceeds PTP."
          : overAmount + " excess versus promise.",
      href: COLLECTIONS_OVER_PROMISE_HREF,
    },
  ];
}

export function collectionsHomepageTiles(kpis: CollectionsHomepageKpis): CollectionsHomepageTile[] {
  return [
    {
      id: "aging",
      name: "Aging",
      href: COLLECTIONS_HOME_HREF,
      icon: "bar-chart-3",
      blurb: "Days-past-due buckets. Drill a band into Letters.",
      metric: formatCollectionsHomepageMoney(kpis.pastDueAmount),
      metricLabel: "open AR",
    },
    {
      id: "task-list",
      name: "Task list",
      href: COLLECTIONS_TASK_LIST_HREF,
      icon: "circle-check",
      blurb: "Chase queue, calendar follow-ups, and create-task.",
      metric: formatCollectionsHomepageCount(kpis.tasksDue),
      metricLabel: "due",
    },
    {
      id: "collectors",
      name: "Collectors",
      href: COLLECTIONS_COLLECTORS_HREF,
      icon: "user",
      blurb: "Assign owners, queues, balance, broken promises, and recovery.",
    },
    {
      id: "over-promise",
      name: "Exceeding promise",
      href: COLLECTIONS_OVER_PROMISE_HREF,
      icon: "triangle-alert",
      blurb: "Customers whose open AR is bigger than promised.",
      metric: formatCollectionsHomepageCount(kpis.overPromiseCount),
      metricLabel: "invoices",
    },
    {
      id: "letters",
      name: "Letters",
      href: COLLECTIONS_LETTERS_HREF,
      icon: "mail",
      blurb: "Assign, print, and blast collection letters.",
      metric: formatCollectionsHomepageCount(kpis.lettersSent),
      metricLabel: "print packs",
    },
    {
      id: "letter-types",
      name: "Letter types",
      href: COLLECTIONS_LETTER_TYPES_HREF,
      icon: "file-pen",
      blurb: "Template catalog the print pack reads.",
    },
    {
      id: "letterhead",
      name: "Document settings",
      href: COLLECTIONS_LETTERHEAD_HREF,
      icon: "image",
      blurb: "Company letterhead and sender name on the pack.",
    },
    {
      id: "notes",
      name: "Notes",
      href: COLLECTIONS_NOTES_HREF,
      icon: "notebook",
      blurb: "Call logs and collection notes by customer.",
    },
    {
      id: "ask-mike",
      name: "Ask Mike Collections",
      href: COLLECTIONS_LANDING_HREF,
      icon: "sparkles",
      blurb: "Ask who is past due, who broke PTP, or what to chase today.",
      askMike: true,
    },
  ];
}

export function collectionsHomepageActions(): CollectionsHomepageAction[] {
  return [
    { id: "aging", label: "Work aging", href: COLLECTIONS_HOME_HREF },
    { id: "tasks", label: "Open task list", href: COLLECTIONS_TASK_LIST_HREF },
    { id: "collectors", label: "Collectors", href: COLLECTIONS_COLLECTORS_HREF },
    { id: "over-promise", label: "Review over-promise", href: COLLECTIONS_OVER_PROMISE_HREF },
    { id: "letters", label: "Letters", href: COLLECTIONS_LETTERS_HREF },
    { id: "notes", label: "Notes", href: COLLECTIONS_NOTES_HREF },
    {
      id: "ask",
      label: "Ask Mike Collections",
      askMike: true,
      question: "Who is past due, and which aging buckets hold the most open AR?",
    },
  ];
}

export function collectionsHomepageTileIds(tiles: CollectionsHomepageTile[]): string[] {
  return tiles.map(function (tile) {
    return tile.id;
  });
}
