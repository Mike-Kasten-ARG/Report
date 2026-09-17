import { formatMorningBriefText, sanitizePolishedHeadline } from "../executiveExceptions";

export type Customer360Source = { label: string; href: string; metric?: string };

export type Customer360Action = { label: string; href: string };

export type Customer360Risk = {
  id: string;
  severity: "critical" | "high" | "watch";
  title: string;
  metric: string;
  why: string;
  href: string;
};

export type Customer360FollowUp = { label: string; question: string };

export type Customer360Brief = {
  health: string;
  headline: string;
  drivers: string[];
  risks: Customer360Risk[];
  actions: Customer360Action[];
  followUps: Customer360FollowUp[];
  text: string;
};

export type Customer360Snap = {
  name: string;
  cust: string;
  score: number | null;
  rank: number | null;
  peers: number;
  letter: string;
  ytd: number;
  lytd: number;
  growthPct: number | null;
  gp: number;
  gpPct: number | null;
  invoices: number;
  arBalance: number;
  arOverdue: number;
  arOverduePct: number;
  arInvoices: number;
  agedAr: number;
  openOrders: number;
  openOrderSales: number;
  agedOpenOrders: number;
  quoteCount: number;
  quoteSales: number;
  quoteOpenPct: number | null;
  quoteExpiredPct: number | null;
  quoteFulfilledPct: number | null;
  hurt: string[];
  help: string[];
  hrefs: {
    scorecard: string;
    invoices: string;
    ar: string;
    arOverdue: string;
    orders: string;
    quotes: string;
  };
};

function compact(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(0) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function countLabel(n: number) {
  return Math.round(Number(n) || 0).toLocaleString("en-US");
}

export const CUSTOMER_360_HEALTH_PROMPT_RULES =
  "Never call a customer Healthy when the scorecard is unscored or YTD sales are ~$0. " +
  "An empty exception or risk list is not evidence of health. " +
  "Keep the tool brief.health label (Unscored, At risk, Mixed, Strained, or Healthy) and state the why.";

export function customerLetterGrade(score: number | null) {
  if (score == null || !Number.isFinite(score)) return { letter: "—", label: "Unscored vs peers" };
  if (score >= 90) return { letter: "A", label: "Top of the peer book" };
  if (score >= 80) return { letter: "B+", label: "Strong vs peers" };
  if (score >= 70) return { letter: "B", label: "Above the peer pack" };
  if (score >= 60) return { letter: "C+", label: "Slightly ahead of peers" };
  if (score >= 50) return { letter: "C", label: "In line with peers" };
  if (score >= 40) return { letter: "D", label: "Behind peers" };
  return { letter: "F", label: "Well behind peers" };
}

function ytdIsEmpty(snap: Customer360Snap) {
  return Math.abs(Number(snap.ytd) || 0) < 1;
}

function scorecardUnscored(snap: Customer360Snap) {
  return snap.score == null || !Number.isFinite(Number(snap.score));
}

function healthLabel(snap: Customer360Snap, risks: Customer360Risk[]) {
  const top = risks[0];
  const unscored = scorecardUnscored(snap);
  const noYtd = ytdIsEmpty(snap);
  // $0 YTD on a selected account is never a healthy read, even with no exceptions.
  if (noYtd) {
    if (top && top.severity === "critical") return "Strained";
    return "At risk";
  }
  // Unscored ≠ healthy. Empty exception list is not a peer grade.
  if (unscored) {
    if (top && top.severity === "critical") return "Strained";
    return "Unscored";
  }
  if (top && top.severity === "critical") return "Strained";
  const score = snap.score as number;
  if (score >= 60 && (!top || top.severity === "watch")) return "Healthy";
  if (score >= 45) return "Mixed";
  return "Strained";
}

function severityFor(score: number): Customer360Risk["severity"] {
  if (score >= 80) return "critical";
  if (score >= 55) return "high";
  return "watch";
}

function pushRisk(rows: Customer360Risk[], row: Omit<Customer360Risk, "severity"> & { weight: number }) {
  rows.push({
    id: row.id,
    severity: severityFor(row.weight),
    title: row.title,
    metric: row.metric,
    why: row.why,
    href: row.href,
  });
}

export function buildCustomer360Risks(snap: Customer360Snap): Customer360Risk[] {
  const rows: Customer360Risk[] = [];
  const hrefs = snap.hrefs;

  if (ytdIsEmpty(snap)) {
    pushRisk(rows, {
      id: "ytd-zero",
      weight: snap.lytd > 0 ? 78 : 64,
      title: "No YTD sales",
      metric:
        compact(snap.ytd) +
        " YTD" +
        (snap.lytd > 0 ? " · LYTD " + compact(snap.lytd) : "") +
        (snap.invoices ? " · " + countLabel(snap.invoices) + " invoices" : ""),
      why:
        snap.lytd > 0
          ? "This account billed last year but has ~$0 year to date in this filter. An empty exception list is not a healthy grade."
          : "YTD sales are ~$0 on a selected account. Missing exceptions is not the same as a healthy book.",
      href: hrefs.invoices,
    });
  }

  if (scorecardUnscored(snap)) {
    pushRisk(rows, {
      id: "unscored",
      weight: 48,
      title: "Scorecard unscored",
      metric: "Unscored vs peers in this filter",
      why: "There is no peer score for this account in the current filter. Unscored is not Healthy.",
      href: hrefs.scorecard,
    });
  }

  if (snap.score != null && snap.score < 50) {
    pushRisk(rows, {
      id: "score",
      weight: Math.min(95, 58 + (50 - snap.score)),
      title: "Scorecard " + (snap.letter || "F"),
      metric:
        snap.letter +
        " · " +
        snap.score.toFixed(1) +
        "/100" +
        (snap.rank != null ? " · rank " + String(snap.rank) : ""),
      why: "Peer rank is the mix — sales, GP%, growth, on-time pay, and quote conversion — not a single invoice.",
      href: hrefs.scorecard,
    });
  }

  if (snap.growthPct != null && snap.growthPct <= -5 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "yoy",
      weight: Math.min(92, 50 + Math.abs(snap.growthPct) * 1.4),
      title: "YTD behind last year",
      metric:
        compact(snap.ytd) +
        " YTD · " +
        (snap.growthPct > 0 ? "+" : "") +
        snap.growthPct.toFixed(1) +
        "% vs LYTD " +
        compact(snap.lytd),
      why: "The year is behind the same span last year — check mix and open quotes before the gap hardens.",
      href: hrefs.invoices,
    });
  }

  if (snap.arOverduePct >= 15 && snap.arOverdue > 0) {
    pushRisk(rows, {
      id: "ar-overdue",
      weight: Math.min(98, 48 + snap.arOverduePct * 1.4),
      title: "Overdue AR",
      metric:
        compact(snap.arOverdue) +
        " overdue · " +
        snap.arOverduePct.toFixed(0) +
        "% of open AR " +
        compact(snap.arBalance),
      why: "Past-due invoices are the fastest cash lever on this account.",
      href: hrefs.arOverdue || hrefs.ar,
    });
  } else if (snap.agedAr > 0 && snap.arBalance > 0) {
    pushRisk(rows, {
      id: "ar-aged",
      weight: Math.min(80, 40 + Math.min(30, snap.agedAr / 4000)),
      title: "Aged open AR",
      metric: compact(snap.agedAr) + " in 91+ day invoices",
      why: "Older balances are the ones that stall and turn into credits or write-off talk.",
      href: hrefs.ar,
    });
  }

  if (snap.agedOpenOrders >= 3 || (snap.openOrderSales > 0 && snap.agedOpenOrders > 0)) {
    pushRisk(rows, {
      id: "aged-orders",
      weight: Math.min(82, 36 + Math.min(28, snap.agedOpenOrders * 6)),
      title: "Aged open orders",
      metric:
        countLabel(snap.agedOpenOrders) +
        " orders 91+ days" +
        (snap.openOrders ? " of " + countLabel(snap.openOrders) + " open (" + compact(snap.openOrderSales) + ")" : ""),
      why: "Stale open orders hide service misses until the customer calls.",
      href: hrefs.orders,
    });
  }

  if (snap.quoteExpiredPct != null && snap.quoteExpiredPct >= 20 && snap.quoteCount > 0) {
    pushRisk(rows, {
      id: "quotes-expired",
      weight: Math.min(75, 30 + snap.quoteExpiredPct * 0.8),
      title: "Quotes expiring or expired",
      metric:
        snap.quoteExpiredPct.toFixed(0) +
        "% expired · " +
        countLabel(snap.quoteCount) +
        " quotes · " +
        compact(snap.quoteSales),
      why: "Expired quotes are near-term revenue that dies if nobody follows up.",
      href: hrefs.quotes,
    });
  } else if (snap.quoteCount > 0 && snap.quoteOpenPct != null && snap.quoteOpenPct >= 50) {
    pushRisk(rows, {
      id: "quotes-open",
      weight: Math.min(62, 24 + snap.quoteOpenPct * 0.4),
      title: "Quotes still open",
      metric:
        snap.quoteOpenPct.toFixed(0) +
        "% open · " +
        countLabel(snap.quoteCount) +
        " quotes · " +
        compact(snap.quoteSales),
      why: "Open quotes are the next order if someone works them this week.",
      href: hrefs.quotes,
    });
  }

  if (snap.gpPct != null && snap.gpPct < 15 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "gp",
      weight: Math.min(78, 40 + (15 - snap.gpPct) * 2),
      title: "Thin GP%",
      metric: snap.gpPct.toFixed(1) + "% GP on " + compact(snap.ytd) + " YTD",
      why: "Volume without margin is a different story than a healthy book.",
      href: hrefs.invoices,
    });
  }

  rows.sort(function (a, b) {
    const rank = { critical: 3, high: 2, watch: 1 };
    if (rank[b.severity] !== rank[a.severity]) return rank[b.severity] - rank[a.severity];
    return a.id < b.id ? -1 : 1;
  });
  return rows.slice(0, 5);
}

function pickPositive(snap: Customer360Snap) {
  if (ytdIsEmpty(snap) && scorecardUnscored(snap)) {
    return "Scorecard unscored and YTD sales are $0 — that is not a healthy read.";
  }
  if (ytdIsEmpty(snap)) {
    return (
      "YTD sales are $0" + (snap.lytd > 0 ? " versus LYTD " + compact(snap.lytd) : " in this filter") + "."
    );
  }
  if (scorecardUnscored(snap)) {
    return "Scorecard unscored vs peers in this filter — no grade to treat as healthy.";
  }
  if (snap.growthPct != null && snap.growthPct >= 3 && snap.ytd > 0) {
    return "YTD sales " + compact(snap.ytd) + " are " + snap.growthPct.toFixed(1) + "% ahead of last year.";
  }
  if (snap.help.length) return snap.help[0];
  if (snap.score != null && snap.rank != null) {
    return "Scorecard " + snap.score.toFixed(1) + "/100, rank " + String(snap.rank) + " of " + countLabel(snap.peers) + ".";
  }
  if (snap.ytd > 0) return "The book still has " + compact(snap.ytd) + " billed year to date.";
  return "No single fire on the exception list.";
}

function buildDrivers(snap: Customer360Snap, risks: Customer360Risk[]) {
  const drivers: string[] = [];
  const n = Math.min(2, risks.length);
  for (let i = 0; i < n; i++) {
    drivers.push(risks[i].metric ? risks[i].title + ": " + risks[i].metric : risks[i].why);
  }
  for (let i = 0; i < snap.hurt.length && drivers.length < 4; i++) {
    if (drivers.indexOf(snap.hurt[i]) < 0) drivers.push("Dragged by " + snap.hurt[i]);
  }
  for (let i = 0; i < snap.help.length && drivers.length < 4; i++) {
    if (drivers.indexOf(snap.help[i]) < 0) drivers.push("Lifted by " + snap.help[i]);
  }
  if (drivers.length < 2) drivers.push(pickPositive(snap));
  if (snap.growthPct != null && snap.ytd > 0 && drivers.length < 4) {
    const verb = snap.growthPct >= 0 ? "ahead of" : "behind";
    const line =
      "YTD sales " +
      compact(snap.ytd) +
      " are " +
      Math.abs(snap.growthPct).toFixed(1) +
      "% " +
      verb +
      " LYTD " +
      compact(snap.lytd) +
      ".";
    if (drivers.indexOf(line) < 0) drivers.push(line);
  }
  const unique: string[] = [];
  for (let i = 0; i < drivers.length; i++) {
    if (unique.indexOf(drivers[i]) < 0) unique.push(drivers[i]);
  }
  return unique.slice(0, 4);
}

function buildActions(snap: Customer360Snap, risks: Customer360Risk[]): Customer360Action[] {
  const actions: Customer360Action[] = [];
  const n = Math.min(3, risks.length);
  for (let i = 0; i < n; i++) {
    const row = risks[i];
    let label = row.title;
    if (row.id === "ar-overdue" || row.id === "ar-aged") label = "Work open AR on " + snap.name + ".";
    else if (row.id === "ytd-zero") label = "Find why YTD sales are $0 on " + snap.name + ".";
    else if (row.id === "unscored") label = "Open the customer scorecard and confirm this filter has invoices.";
    else if (row.id === "yoy") label = "Open invoices and check the YoY mix.";
    else if (row.id === "score") label = "Dig into the customer scorecard mix.";
    else if (row.id === "aged-orders") label = "Clear aged open orders.";
    else if (row.id === "quotes-expired" || row.id === "quotes-open") label = "Work open and expiring quotes.";
    else if (row.id === "gp") label = "Review invoice margin on recent tickets.";
    actions.push({ label: label, href: row.href });
  }
  if (!actions.length) {
    actions.push({ label: "Stay on collections, open orders, and quote follow-up.", href: snap.hrefs.scorecard });
  }
  while (actions.length < 3) {
    const extras: Customer360Action[] = [
      { label: "Review recent invoices for " + snap.name + ".", href: snap.hrefs.invoices },
      { label: "Check open orders still sitting on the book.", href: snap.hrefs.orders },
      { label: "Work outstanding quotes before they expire.", href: snap.hrefs.quotes },
    ];
    const next = extras[actions.length] || extras[0];
    let found = false;
    for (let i = 0; i < actions.length; i++) {
      if (actions[i].href === next.href) found = true;
    }
    if (!found) actions.push(next);
    else break;
  }
  return actions.slice(0, 3);
}

function defaultHeadline(snap: Customer360Snap, risks: Customer360Risk[], health: string) {
  const gradeBit =
    snap.score != null
      ? "Scorecard " + snap.letter + " (" + snap.score.toFixed(1) + "/100)."
      : "Scorecard unscored in this filter.";
  const top = risks[0];
  if (top) return health + ". " + gradeBit + " Biggest risk: " + (top.metric || top.why) + ".";
  return health + ". " + gradeBit + " " + pickPositive(snap);
}

export function buildCustomer360FollowUps(snap: Customer360Snap): Customer360FollowUp[] {
  const name = snap.name || "this customer";
  const cust = snap.cust || name;
  return [
    {
      label: "Score and rank",
      question: "What is the customer scorecard grade and rank for " + cust + " (" + name + ")?",
    },
    {
      label: "AR overdue",
      question: "How much open AR and overdue AR does customer " + cust + " (" + name + ") have?",
    },
    {
      label: "Orders and quotes",
      question: "How much is in open orders and outstanding quotes for customer " + cust + " (" + name + ")?",
    },
    {
      label: "What to do next",
      question: "How healthy is this customer " + cust + " and what should I do next?",
    },
  ];
}

export function buildCustomer360Brief(snap: Customer360Snap): Customer360Brief {
  const risks = buildCustomer360Risks(snap);
  const health = healthLabel(snap, risks);
  const drivers = buildDrivers(snap, risks);
  const actions = buildActions(snap, risks);
  const headline = defaultHeadline(snap, risks, health);
  const followUps = buildCustomer360FollowUps(snap);
  return {
    health: health,
    headline: headline,
    drivers: drivers,
    risks: risks,
    actions: actions,
    followUps: followUps,
    text: formatMorningBriefText({ health: health, headline: headline, drivers: drivers, actions: actions }),
  };
}

export function customer360Prompt(snap: Customer360Snap, brief: Customer360Brief) {
  return (
    "You are Mike, the Ask Mike BI analyst for an electrical wholesale distributor. " +
    "Rewrite ONLY the account headline below. Keep the same facts and numbers. " +
    "Do not add metrics that are not in the facts. Do not invent drivers or actions.\n\n" +
    "Rules:\n" +
    "- Start with the health label: " +
    brief.health +
    ".\n" +
    "- " +
    CUSTOMER_360_HEALTH_PROMPT_RULES +
    "\n" +
    "- Do not rewrite Unscored or At risk into Healthy.\n" +
    "- One or two sentences, max 45 words.\n" +
    "- Plain text only. No markdown. No bullet list.\n" +
    "- Never mention sync gaps, extract freshness, or missing warehouses.\n\n" +
    "Headline to rewrite:\n" +
    brief.headline +
    "\n\nFacts (JSON):\n" +
    JSON.stringify(
      {
        customer: snap.name,
        cust: snap.cust,
        health: brief.health,
        letter: snap.letter,
        score: snap.score,
        rank: snap.rank,
        ytd: snap.ytd,
        lytd: snap.lytd,
        growthPct: snap.growthPct,
        gp: snap.gp,
        gpPct: snap.gpPct,
        arBalance: snap.arBalance,
        arOverdue: snap.arOverdue,
        arOverduePct: snap.arOverduePct,
        openOrders: snap.openOrders,
        openOrderSales: snap.openOrderSales,
        quoteCount: snap.quoteCount,
        quoteSales: snap.quoteSales,
        drivers: brief.drivers,
        risks: brief.risks.map(function (row) {
          return { id: row.id, title: row.title, metric: row.metric };
        }),
        actions: brief.actions.map(function (row) {
          return row.label;
        }),
      },
      null,
      2
    )
  );
}

export function polishCustomer360Brief(brief: Customer360Brief, rawHeadline: string): Customer360Brief {
  const headline = sanitizePolishedHeadline(rawHeadline, brief.health, brief.headline);
  return {
    health: brief.health,
    headline: headline,
    drivers: brief.drivers,
    risks: brief.risks,
    actions: brief.actions,
    followUps: brief.followUps,
    text: formatMorningBriefText({
      health: brief.health,
      headline: headline,
      drivers: brief.drivers,
      actions: brief.actions,
    }),
  };
}

export function defaultCustomer360Sources(hrefs: Customer360Snap["hrefs"]): Customer360Source[] {
  return [
    { label: "Customer Scorecard", href: hrefs.scorecard, metric: "peer score / YTD vs LYTD" },
    { label: "Invoice invoices", href: hrefs.invoices, metric: "recent invoices" },
    { label: "AR Open", href: hrefs.ar, metric: "open AR / aging" },
    { label: "Open Orders", href: hrefs.orders, metric: "open SO $" },
    { label: "Open Quotes", href: hrefs.quotes, metric: "quotes outstanding" },
  ];
}
