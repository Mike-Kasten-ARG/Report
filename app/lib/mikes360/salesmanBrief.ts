import { formatMorningBriefText, sanitizePolishedHeadline } from "../executiveExceptions";
import { salesLetterGrade } from "../salesScorecard";

export type Salesman360Source = { label: string; href: string; metric?: string };

export type Salesman360Action = { label: string; href: string };

export type Salesman360Risk = {
  id: string;
  severity: "critical" | "high" | "watch";
  title: string;
  metric: string;
  why: string;
  href: string;
};

export type Salesman360FollowUp = { label: string; question: string };

export type Salesman360Brief = {
  health: string;
  headline: string;
  drivers: string[];
  risks: Salesman360Risk[];
  actions: Salesman360Action[];
  followUps: Salesman360FollowUp[];
  text: string;
};

export type Salesman360Snap = {
  name: string;
  code: string;
  score: number | null;
  letter: string;
  gradeLabel: string;
  ytd: number;
  lytd: number;
  growthPct: number | null;
  gp: number;
  gpPct: number | null;
  invoices: number;
  customers: number;
  avgInvoice: number;
  arBalance: number;
  arOverdue: number;
  arOverduePct: number;
  openOrders: number;
  openOrderSales: number;
  agedOpenOrders: number;
  quoteCount: number;
  quoteSales: number;
  quoteOpenPct: number | null;
  quoteExpiredPct: number | null;
  topCustomerName: string;
  topCustomerSales: number;
  topCustomerShare: number | null;
  marginDropName: string;
  marginDrop: number;
  hurt: string[];
  help: string[];
  hrefs: {
    scorecard: string;
    customerScorecard: string;
    invoices: string;
    margin: string;
    ar: string;
    arOverdue: string;
    orders: string;
    quotes: string;
    topCustomers: string;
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

export function salesmanLetterGrade(score: number | null) {
  if (score == null || !Number.isFinite(score)) return { letter: "—", label: "Unscored vs last year" };
  return salesLetterGrade(score);
}

function healthLabel(snap: Salesman360Snap, risks: Salesman360Risk[]) {
  const top = risks[0];
  if (top && top.severity === "critical") return "Strained";
  const score = snap.score;
  if (score != null && score >= 60 && (!top || top.severity === "watch")) return "Healthy";
  if (score != null && score >= 45) return "Mixed";
  if (score == null && !risks.length && snap.ytd > 0) return "Mixed";
  if (!risks.length && (score == null || score >= 50)) return "Healthy";
  return "Strained";
}

function severityFor(score: number): Salesman360Risk["severity"] {
  if (score >= 80) return "critical";
  if (score >= 55) return "high";
  return "watch";
}

function pushRisk(rows: Salesman360Risk[], row: Omit<Salesman360Risk, "severity"> & { weight: number }) {
  rows.push({
    id: row.id,
    severity: severityFor(row.weight),
    title: row.title,
    metric: row.metric,
    why: row.why,
    href: row.href,
  });
}

export function buildSalesman360Risks(snap: Salesman360Snap): Salesman360Risk[] {
  const rows: Salesman360Risk[] = [];
  const hrefs = snap.hrefs;

  if (snap.score != null && snap.score < 50) {
    pushRisk(rows, {
      id: "score",
      weight: Math.min(95, 58 + (50 - snap.score)),
      title: "Sales scorecard " + (snap.letter || "F"),
      metric:
        snap.letter +
        " · " +
        snap.score.toFixed(1) +
        "/100" +
        (snap.gradeLabel ? " · " + snap.gradeLabel : ""),
      why: "The sales scorecard is the mix — sales $, GP$, GP%, customers, and avg invoice vs last year — not a single ticket.",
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
      why: "This book is behind the same span last year — check mix, top accounts, and open quotes before the gap hardens.",
      href: hrefs.invoices,
    });
  }

  if (snap.gpPct != null && snap.gpPct < 15 && snap.ytd > 0) {
    pushRisk(rows, {
      id: "gp",
      weight: Math.min(78, 40 + (15 - snap.gpPct) * 2),
      title: "Thin GP%",
      metric: snap.gpPct.toFixed(1) + "% GP on " + compact(snap.ytd) + " YTD",
      why: "Volume without margin is a different story than a healthy book.",
      href: hrefs.margin,
    });
  }

  if (snap.topCustomerShare != null && snap.topCustomerShare >= 40 && snap.topCustomerSales > 0) {
    pushRisk(rows, {
      id: "concentration",
      weight: Math.min(80, 36 + snap.topCustomerShare * 0.6),
      title: "Book concentrated",
      metric:
        (snap.topCustomerName || "Top account") +
        " · " +
        compact(snap.topCustomerSales) +
        " · " +
        snap.topCustomerShare.toFixed(0) +
        "% of YTD",
      why: "One account is carrying a large share of this salesman's billed year.",
      href: hrefs.topCustomers,
    });
  }

  if (snap.marginDrop < 0 && snap.marginDropName) {
    pushRisk(rows, {
      id: "margin-drop",
      weight: Math.min(76, 38 + Math.min(30, Math.abs(snap.marginDrop) / 4000)),
      title: "Margin drop",
      metric: snap.marginDropName + " · GP " + compact(snap.marginDrop) + " vs last year",
      why: "The Margin Report already flagged a customer on this book whose GP$ fell versus last year.",
      href: hrefs.margin,
    });
  }

  if (snap.arOverduePct >= 15 && snap.arOverdue > 0) {
    pushRisk(rows, {
      id: "ar-overdue",
      weight: Math.min(90, 46 + snap.arOverduePct * 1.2),
      title: "Overdue AR on the book",
      metric:
        compact(snap.arOverdue) +
        " overdue · " +
        snap.arOverduePct.toFixed(0) +
        "% of open AR " +
        compact(snap.arBalance),
      why: "Past-due invoices on this salesman's accounts are the fastest cash lever.",
      href: hrefs.arOverdue || hrefs.ar,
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

  rows.sort(function (a, b) {
    const rank = { critical: 3, high: 2, watch: 1 };
    if (rank[b.severity] !== rank[a.severity]) return rank[b.severity] - rank[a.severity];
    return a.id < b.id ? -1 : 1;
  });
  return rows.slice(0, 5);
}

function pickPositive(snap: Salesman360Snap) {
  if (snap.growthPct != null && snap.growthPct >= 3 && snap.ytd > 0) {
    return "YTD sales " + compact(snap.ytd) + " are " + snap.growthPct.toFixed(1) + "% ahead of last year.";
  }
  if (snap.help.length) return snap.help[0];
  if (snap.score != null) {
    return "Sales scorecard " + snap.score.toFixed(1) + "/100" + (snap.gradeLabel ? " · " + snap.gradeLabel : "") + ".";
  }
  if (snap.ytd > 0) return "The book still has " + compact(snap.ytd) + " billed year to date.";
  return "No single fire on the exception list.";
}

function buildDrivers(snap: Salesman360Snap, risks: Salesman360Risk[]) {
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

function buildActions(snap: Salesman360Snap, risks: Salesman360Risk[]): Salesman360Action[] {
  const actions: Salesman360Action[] = [];
  const n = Math.min(3, risks.length);
  for (let i = 0; i < n; i++) {
    const row = risks[i];
    let label = row.title;
    if (row.id === "yoy") label = "Open invoices and check the YoY mix for " + snap.name + ".";
    else if (row.id === "score") label = "Dig into the sales scorecard mix.";
    else if (row.id === "gp" || row.id === "margin-drop") label = "Review margin on this book.";
    else if (row.id === "concentration") label = "Review the top account on this book.";
    else if (row.id === "aged-orders") label = "Clear aged open orders.";
    else if (row.id === "quotes-expired" || row.id === "quotes-open") label = "Work open and expiring quotes.";
    else if (row.id === "ar-overdue") label = "Work overdue AR on this book.";
    actions.push({ label: label, href: row.href });
  }
  if (!actions.length) {
    actions.push({ label: "Stay on invoices, top accounts, and quote follow-up.", href: snap.hrefs.scorecard });
  }
  while (actions.length < 3) {
    const extras: Salesman360Action[] = [
      { label: "Review Invoice Dash for " + snap.name + ".", href: snap.hrefs.invoices },
      { label: "Check this salesman's top customers.", href: snap.hrefs.topCustomers },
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

function defaultHeadline(snap: Salesman360Snap, risks: Salesman360Risk[], health: string) {
  const gradeBit =
    snap.score != null
      ? "Sales scorecard " + snap.letter + " (" + snap.score.toFixed(1) + "/100)."
      : "Sales scorecard unscored in this filter.";
  const top = risks[0];
  if (top) return health + ". " + gradeBit + " Biggest risk: " + (top.metric || top.why) + ".";
  return health + ". " + gradeBit + " " + pickPositive(snap);
}

export function buildSalesman360FollowUps(snap: Salesman360Snap): Salesman360FollowUp[] {
  const name = snap.name || "this salesman";
  return [
    {
      label: "Score and grade",
      question: "What is the sales scorecard grade for salesman " + name + "?",
    },
    {
      label: "Top customers",
      question: "Who are the top customers and margin risks for salesman " + name + "?",
    },
    {
      label: "Orders and quotes",
      question: "How much is in open orders and outstanding quotes for salesman " + name + "?",
    },
    {
      label: "What to do next",
      question: "How healthy is this salesman " + name + " and what should I do next?",
    },
  ];
}

export function buildSalesman360Brief(snap: Salesman360Snap): Salesman360Brief {
  const risks = buildSalesman360Risks(snap);
  const health = healthLabel(snap, risks);
  const drivers = buildDrivers(snap, risks);
  const actions = buildActions(snap, risks);
  const headline = defaultHeadline(snap, risks, health);
  const followUps = buildSalesman360FollowUps(snap);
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

export function salesman360Prompt(snap: Salesman360Snap, brief: Salesman360Brief) {
  return (
    "You are Mike, the Ask Mike BI analyst for an electrical wholesale distributor. " +
    "Rewrite ONLY the salesman headline below. Keep the same facts and numbers. " +
    "Do not add metrics that are not in the facts. Do not invent drivers or actions.\n\n" +
    "Rules:\n" +
    "- Start with the health label: " +
    brief.health +
    ".\n" +
    "- One or two sentences, max 45 words.\n" +
    "- Plain text only. No markdown. No bullet list.\n" +
    "- Never mention sync gaps, extract freshness, or missing warehouses.\n\n" +
    "Headline to rewrite:\n" +
    brief.headline +
    "\n\nFacts (JSON):\n" +
    JSON.stringify(
      {
        salesman: snap.name,
        code: snap.code,
        health: brief.health,
        letter: snap.letter,
        score: snap.score,
        ytd: snap.ytd,
        lytd: snap.lytd,
        growthPct: snap.growthPct,
        gp: snap.gp,
        gpPct: snap.gpPct,
        customers: snap.customers,
        openOrders: snap.openOrders,
        openOrderSales: snap.openOrderSales,
        quoteCount: snap.quoteCount,
        quoteSales: snap.quoteSales,
        topCustomerName: snap.topCustomerName,
        topCustomerShare: snap.topCustomerShare,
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

export function polishSalesman360Brief(brief: Salesman360Brief, rawHeadline: string): Salesman360Brief {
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

export function defaultSalesman360Sources(hrefs: Salesman360Snap["hrefs"]): Salesman360Source[] {
  return [
    { label: "Sales Scorecard", href: hrefs.scorecard, metric: "YTD grade vs LYTD" },
    { label: "Invoice Overview", href: hrefs.invoices, metric: "YTD / YoY sales" },
    { label: "Customer Scorecard", href: hrefs.customerScorecard, metric: "accounts on this book" },
    { label: "Top Customers", href: hrefs.topCustomers, metric: "sales / GP by account" },
    { label: "Margin Report", href: hrefs.margin, metric: "GP$ drop signals" },
    { label: "Open Orders", href: hrefs.orders, metric: "open SO $" },
    { label: "Open Quotes", href: hrefs.quotes, metric: "quotes outstanding" },
  ];
}
